#ifndef COMPONENTS_MASKPILOT_PROXY_AUTHENTICATION_H_
#define COMPONENTS_MASKPILOT_PROXY_AUTHENTICATION_H_

#include <memory>

#include "content/public/browser/login_delegate.h"
#include "net/base/auth.h"

namespace maskpilot {

// Called during browser-client construction, before network challenges arrive.
void InitializeProxyAuthentication();

std::unique_ptr<content::LoginDelegate> CreateProxyAuthenticationDelegate(
    const net::AuthChallengeInfo& challenge,
    bool first_auth_attempt,
    content::LoginDelegate::LoginAuthRequiredCallback& callback);

}  // namespace maskpilot

#endif  // COMPONENTS_MASKPILOT_PROXY_AUTHENTICATION_H_
