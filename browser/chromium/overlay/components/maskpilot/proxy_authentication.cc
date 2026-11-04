#include "components/maskpilot/proxy_authentication.h"

#include <optional>
#include <utility>

#include "base/command_line.h"
#include "base/files/file_util.h"
#include "base/functional/bind.h"
#include "base/json/json_reader.h"
#include "base/memory/weak_ptr.h"
#include "base/no_destructor.h"
#include "base/strings/utf_string_conversions.h"
#include "base/task/single_thread_task_runner.h"
#include "components/maskpilot/switches.h"
#include "url/gurl.h"
#include "url/scheme_host_port.h"

namespace maskpilot {
namespace {

struct ProxyAuthentication {
  url::SchemeHostPort endpoint;
  net::AuthCredentials credentials;
};

std::optional<ProxyAuthentication> LoadProxyAuthentication() {
  const auto* command_line = base::CommandLine::ForCurrentProcess();
  if (command_line->HasSwitch("type")) {
    return std::nullopt;
  }
  const base::FilePath path =
      command_line->GetSwitchValuePath(switches::kMaskPilotProxyAuthConfig);
  if (path.empty()) {
    return std::nullopt;
  }
  std::string json;
  if (!base::ReadFileToStringWithMaxSize(path, &json, 64 * 1024)) {
    return std::nullopt;
  }
  auto root = base::JSONReader::ReadDict(json);
  if (!root || root->FindInt("schemaVersion") != 1) {
    return std::nullopt;
  }
  const std::string* profile = root->FindString("profileId");
  const std::string* plan = root->FindString("planId");
  const std::string* proxy = root->FindString("proxyId");
  const std::string* endpoint = root->FindString("endpoint");
  const std::string* username = root->FindString("username");
  const std::string* password = root->FindString("password");
  if (!profile || profile->empty() || !plan || plan->empty() || !proxy ||
      proxy->empty() || !endpoint || !username || !password ||
      (username->empty() && password->empty()) ||
      username->find(':') != std::string::npos ||
      *profile !=
          command_line->GetSwitchValuePath(switches::kMaskPilotProfileId)
              .AsUTF8Unsafe()) {
    return std::nullopt;
  }
  const GURL endpoint_url(*endpoint);
  if (!endpoint_url.is_valid() || !endpoint_url.SchemeIsHTTPOrHTTPS() ||
      endpoint_url.has_username() || endpoint_url.has_password()) {
    return std::nullopt;
  }
  ProxyAuthentication authentication{
      url::SchemeHostPort(endpoint_url),
      net::AuthCredentials(base::UTF8ToUTF16(*username),
                           base::UTF8ToUTF16(*password))};
  // The browser keeps its launch snapshot in memory, independently of its
  // manager. Consume only a validated launch file; the adapter also cleans
  // every terminal path.
  base::DeleteFile(path);
  return authentication;
}

const std::optional<ProxyAuthentication>& GetProxyAuthentication() {
  static const base::NoDestructor<std::optional<ProxyAuthentication>>
      authentication(LoadProxyAuthentication());
  return *authentication;
}

class ProxyLoginDelegate final : public content::LoginDelegate {
 public:
  ProxyLoginDelegate(std::optional<net::AuthCredentials> credentials,
                     LoginAuthRequiredCallback callback)
      : credentials_(std::move(credentials)), callback_(std::move(callback)) {
    base::SingleThreadTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE, base::BindOnce(&ProxyLoginDelegate::Complete,
                                  weak_factory_.GetWeakPtr()));
  }

 private:
  void Complete() { std::move(callback_).Run(credentials_); }

  const std::optional<net::AuthCredentials> credentials_;
  LoginAuthRequiredCallback callback_;
  base::WeakPtrFactory<ProxyLoginDelegate> weak_factory_{this};
};

}  // namespace

void InitializeProxyAuthentication() {
  GetProxyAuthentication();
}

std::unique_ptr<content::LoginDelegate> CreateProxyAuthenticationDelegate(
    const net::AuthChallengeInfo& challenge,
    bool first_auth_attempt,
    content::LoginDelegate::LoginAuthRequiredCallback& callback) {
  const auto& authentication = GetProxyAuthentication();
  if (!authentication || !challenge.is_proxy ||
      challenge.challenger.host() != authentication->endpoint.host() ||
      challenge.challenger.port() != authentication->endpoint.port()) {
    return nullptr;
  }
  std::optional<net::AuthCredentials> credentials;
  if (first_auth_attempt && challenge.scheme == "basic") {
    credentials = authentication->credentials;
  }
  return std::make_unique<ProxyLoginDelegate>(std::move(credentials),
                                              std::move(callback));
}

}  // namespace maskpilot
