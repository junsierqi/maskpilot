#include "components/maskpilot/runtime_config.h"

#include <algorithm>
#include <cmath>
#include <limits>

#include "base/base64.h"
#include "base/command_line.h"
#include "base/files/file_util.h"
#include "base/json/json_reader.h"
#include "base/json/json_writer.h"
#include "base/logging.h"
#include "base/metrics/histogram_macros_local.h"
#include "base/no_destructor.h"
#include "base/strings/string_util.h"
#include "base/values.h"
#include "components/maskpilot/switches.h"

namespace maskpilot {

UserAgentBrand::UserAgentBrand() = default;
UserAgentBrand::UserAgentBrand(const UserAgentBrand& other) = default;
UserAgentBrand& UserAgentBrand::operator=(const UserAgentBrand& other) =
    default;
UserAgentBrand::~UserAgentBrand() = default;

UserAgentClientHintsConfig::UserAgentClientHintsConfig() = default;
UserAgentClientHintsConfig::UserAgentClientHintsConfig(
    const UserAgentClientHintsConfig& other) = default;
UserAgentClientHintsConfig& UserAgentClientHintsConfig::operator=(
    const UserAgentClientHintsConfig& other) = default;
UserAgentClientHintsConfig::~UserAgentClientHintsConfig() = default;

WebGlParameterOverride::WebGlParameterOverride() = default;
WebGlParameterOverride::WebGlParameterOverride(
    const WebGlParameterOverride& other) = default;
WebGlParameterOverride& WebGlParameterOverride::operator=(
    const WebGlParameterOverride& other) = default;
WebGlParameterOverride::~WebGlParameterOverride() = default;

CanvasNoiseConfig::CanvasNoiseConfig() = default;
CanvasNoiseConfig::CanvasNoiseConfig(const CanvasNoiseConfig& other) = default;
CanvasNoiseConfig& CanvasNoiseConfig::operator=(
    const CanvasNoiseConfig& other) = default;
CanvasNoiseConfig::~CanvasNoiseConfig() = default;

HardwareConfig::HardwareConfig() = default;
HardwareConfig::HardwareConfig(const HardwareConfig& other) = default;
HardwareConfig& HardwareConfig::operator=(const HardwareConfig& other) =
    default;
HardwareConfig::~HardwareConfig() = default;

RuntimeConfig::RuntimeConfig() = default;
RuntimeConfig::RuntimeConfig(const RuntimeConfig& other) = default;
RuntimeConfig& RuntimeConfig::operator=(const RuntimeConfig& other) = default;
RuntimeConfig::~RuntimeConfig() = default;

namespace {

constexpr size_t kMaxRuntimeConfigBytes = 1024 * 1024;
constexpr size_t kLocalPortBitmapBytes = 65536 / 8;

std::string TrimConfigString(const std::string& value) {
  return std::string(base::TrimWhitespaceASCII(value, base::TRIM_ALL));
}

void LoadNetwork(const base::Value::Dict& fingerprint, RuntimeConfig* config) {
  const base::Value::Dict* network = fingerprint.FindDict("network");
  const std::string* policy = network ? network->FindString("webRtc") : nullptr;
  config->web_rtc_blocked = policy && *policy == "block";
  config->local_port_guard_enabled = false;
  config->local_port_allowlist_bits.clear();
  const auto* guard = network ? network->FindDict("portGuard") : nullptr;
  const auto* guard_policy = guard ? guard->FindString("policy") : nullptr;
  if (!guard_policy || *guard_policy != "block-localhost") {
    return;
  }
  config->local_port_guard_enabled = true;
  const auto* bitmap = guard->FindString("allowlistBitmap");
  std::string decoded;
  if (bitmap && bitmap->size() == ((kLocalPortBitmapBytes + 2) / 3) * 4 &&
      base::Base64Decode(*bitmap, &decoded) &&
      decoded.size() == kLocalPortBitmapBytes &&
      (static_cast<uint8_t>(decoded[0]) & 1) == 0) {
    config->local_port_allowlist_bits = std::move(decoded);
  }
}

void LoadMedia(const base::Value::Dict& fingerprint, RuntimeConfig* config) {
  const auto* media = fingerprint.FindDict("media");
  const auto* speech = media ? media->FindString("speechVoices") : nullptr;
  config->empty_speech_voices = speech && *speech == "empty";
  const auto* devices = media ? media->FindString("mediaDevices") : nullptr;
  config->empty_media_devices = devices && *devices == "empty";
  const auto* pdf = media ? media->FindString("pdfViewer") : nullptr;
  config->pdf_viewer_hidden = pdf && *pdf == "hidden";
  const auto* optional_apis =
      media ? media->FindString("highSignalApis") : nullptr;
  config->high_signal_apis_hidden = optional_apis && *optional_apis == "hidden";
}

void LoadWebGpu(const base::Value::Dict& fingerprint, RuntimeConfig* config) {
  const base::Value::Dict* webgpu = fingerprint.FindDict("webgpu");
  const std::string* policy = webgpu ? webgpu->FindString("policy") : nullptr;
  config->web_gpu_disabled = policy && *policy == "disabled";
}

void LoadAudio(const base::Value::Dict& fingerprint, RuntimeConfig* config) {
  const auto* audio = fingerprint.FindDict("audio");
  const auto* policy = audio ? audio->FindString("policy") : nullptr;
  const auto seed = audio ? audio->FindInt("noiseSeed") : absl::nullopt;
  if (policy && *policy == "stable" && seed && *seed >= 0) {
    config->audio_noise_seed = static_cast<uint32_t>(*seed);
  }
}

void LoadDisplay(const base::Value::Dict& fingerprint, RuntimeConfig* config) {
  const base::Value::Dict* display = fingerprint.FindDict("display");
  if (!display) {
    return;
  }
  const auto width = display->FindInt("width");
  const auto height = display->FindInt("height");
  const auto scale = display->FindDouble("deviceScaleFactor");
  if (!width || !height || !scale || *width <= 0 || *height <= 0 ||
      !std::isfinite(*scale) || *scale <= 0 ||
      !std::isfinite(static_cast<float>(*scale)) ||
      static_cast<float>(*scale) <= 0 ||
      *width * *scale > std::numeric_limits<int>::max() ||
      *height * *scale > std::numeric_limits<int>::max()) {
    LOG(WARNING) << "MaskPilot display configuration is invalid";
    return;
  }
  config->display.present = true;
  config->display.width = *width;
  config->display.height = *height;
  config->display.device_scale_factor = *scale;
}

void LoadLocale(const base::Value::Dict& fingerprint, RuntimeConfig* config) {
  const base::Value::Dict* locale = fingerprint.FindDict("locale");
  if (!locale) {
    return;
  }

  if (const std::string* language = locale->FindString("language")) {
    config->locale_language = TrimConfigString(*language);
  }
  if (const std::string* timezone = locale->FindString("timezone")) {
    config->locale_timezone = TrimConfigString(*timezone);
  }

  if (const base::Value::List* languages = locale->FindList("languages")) {
    for (const base::Value& language_value : *languages) {
      const std::string* language = language_value.GetIfString();
      if (!language) {
        continue;
      }

      std::string trimmed = TrimConfigString(*language);
      if (!trimmed.empty()) {
        config->locale_languages.push_back(trimmed);
      }
    }
  }

  if (config->locale_languages.empty() && !config->locale_language.empty()) {
    config->locale_languages.push_back(config->locale_language);
  }
}

void LoadClientHints(const base::Value::Dict& fingerprint,
                     RuntimeConfig* config) {
  const base::Value::Dict* client_hints = fingerprint.FindDict("clientHints");
  if (!client_hints) {
    return;
  }

  config->client_hints.present = true;

  if (const base::Value::List* brands = client_hints->FindList("brands")) {
    for (const base::Value& brand_value : *brands) {
      const base::Value::Dict* brand_dict = brand_value.GetIfDict();
      if (!brand_dict) {
        continue;
      }

      const std::string* brand = brand_dict->FindString("brand");
      const std::string* version = brand_dict->FindString("version");
      if (!brand || !version || brand->empty() || version->empty()) {
        continue;
      }

      UserAgentBrand item;
      item.brand = *brand;
      item.version = *version;
      config->client_hints.brands.push_back(item);
    }
  }

  if (const std::string* platform = client_hints->FindString("platform")) {
    config->client_hints.platform = *platform;
  }
  if (const std::string* platform_version =
          client_hints->FindString("platformVersion")) {
    config->client_hints.platform_version = *platform_version;
    config->client_hints.has_platform_version = true;
  }
  if (const std::string* architecture =
          client_hints->FindString("architecture")) {
    config->client_hints.architecture = *architecture;
    config->client_hints.has_architecture = true;
  }
  if (const std::string* bitness = client_hints->FindString("bitness")) {
    config->client_hints.bitness = *bitness;
    config->client_hints.has_bitness = true;
  }
  absl::optional<bool> mobile = client_hints->FindBool("mobile");
  if (mobile.has_value()) {
    config->client_hints.mobile = mobile.value();
    config->client_hints.has_mobile = true;
  }
}

void LoadHardware(const base::Value::Dict& fingerprint, RuntimeConfig* config) {
  const base::Value::Dict* hardware = fingerprint.FindDict("hardware");
  if (!hardware) {
    return;
  }

  const auto cpu_cores = hardware->FindDouble("cpuCores");
  const auto memory_gb = hardware->FindDouble("memoryGb");
  if (cpu_cores && std::isfinite(*cpu_cores) && *cpu_cores > 0 &&
      *cpu_cores <= std::numeric_limits<uint32_t>::max() &&
      std::floor(*cpu_cores) == *cpu_cores) {
    config->hardware.cpu_cores = static_cast<uint32_t>(*cpu_cores);
  }
  if (memory_gb && std::isfinite(*memory_gb) && *memory_gb > 0 &&
      std::isfinite(static_cast<float>(*memory_gb)) &&
      static_cast<float>(*memory_gb) > 0) {
    config->hardware.memory_gb = static_cast<float>(*memory_gb);
  }
  if (const std::string* platform = hardware->FindString("platform");
      platform && !platform->empty()) {
    config->hardware.platform = *platform;
  }
  config->hardware.present = config->hardware.cpu_cores > 0 ||
                             config->hardware.memory_gb > 0 ||
                             !config->hardware.platform.empty();
}

void LoadFixedLocation(const base::Value::Dict& fingerprint,
                       RuntimeConfig* config) {
  const base::Value::Dict* location = fingerprint.FindDict("location");
  if (!location || !location->FindString("mode") ||
      *location->FindString("mode") != "override") {
    return;
  }
  const auto latitude = location->FindDouble("latitude");
  const auto longitude = location->FindDouble("longitude");
  const auto accuracy = location->FindDouble("accuracy");
  if (!latitude || !longitude || !accuracy || !std::isfinite(*latitude) ||
      !std::isfinite(*longitude) || !std::isfinite(*accuracy) ||
      std::abs(*latitude) > 90 || std::abs(*longitude) > 180 || *accuracy < 0) {
    return;
  }
  config->fixed_location =
      FixedLocationConfig{*latitude, *longitude, *accuracy};
}

void LoadWebGl(const base::Value::Dict& fingerprint, RuntimeConfig* config) {
  const base::Value::Dict* webgl = fingerprint.FindDict("webgl");
  if (!webgl) {
    return;
  }

  const base::Value::Dict* expected_parameters =
      webgl->FindDict("expectedParameters");
  if (!expected_parameters) {
    return;
  }

  for (auto item : *expected_parameters) {
    WebGlParameterOverride override;
    override.name = item.first;

    if (item.second.is_bool()) {
      override.type = WebGlParameterOverride::Type::kBool;
      override.bool_value = item.second.GetBool();
    } else if (item.second.is_int()) {
      override.type = WebGlParameterOverride::Type::kInt;
      override.int_value = item.second.GetInt();
    } else if (item.second.is_double()) {
      override.type = WebGlParameterOverride::Type::kDouble;
      override.double_value = item.second.GetDouble();
    } else if (item.second.is_string()) {
      override.type = WebGlParameterOverride::Type::kString;
      override.string_value = item.second.GetString();
    } else {
      continue;
    }

    if (!override.name.empty()) {
      config->webgl_parameter_overrides.push_back(override);
    }
  }
}

void LoadCanvas(const base::Value::Dict& fingerprint, RuntimeConfig* config) {
  const base::Value::Dict* canvas = fingerprint.FindDict("canvas");
  if (!canvas) {
    return;
  }

  absl::optional<double> noise_seed = canvas->FindDouble("noiseSeed");
  absl::optional<int> noise_amplitude = canvas->FindInt("noiseAmplitude");
  if (!noise_seed.has_value() || !noise_amplitude.has_value()) {
    return;
  }

  config->canvas_noise.present = true;
  config->canvas_noise.noise_seed =
      static_cast<uint32_t>(std::max(0.0, noise_seed.value()));
  config->canvas_noise.noise_amplitude =
      std::max(0, std::min(3, noise_amplitude.value()));
}

void LoadFonts(const base::Value::Dict& fingerprint, RuntimeConfig* config) {
  const base::Value::Dict* fonts = fingerprint.FindDict("fonts");
  if (!fonts) {
    return;
  }

  const auto* rects = fonts->FindDict("clientRects");
  const auto* policy = rects ? rects->FindString("policy") : nullptr;
  const auto seed = rects ? rects->FindInt("noiseSeed") : absl::nullopt;
  if (policy && *policy == "stable-noise" && seed && *seed >= 0) {
    config->client_rects_noise_seed = static_cast<uint32_t>(*seed);
  }

  const base::Value::List* expected_families =
      fonts->FindList("expectedFamilies");
  if (!expected_families) {
    return;
  }

  for (const base::Value& family_value : *expected_families) {
    const std::string* family = family_value.GetIfString();
    if (!family) {
      continue;
    }

    std::string trimmed = TrimConfigString(*family);
    if (!trimmed.empty()) {
      config->font_expected_families.push_back(trimmed);
    }
  }
}

void LoadRendererConfigSwitch(const base::CommandLine* command_line,
                              RuntimeConfig* config) {
  std::string renderer_config_json =
      command_line->GetSwitchValueASCII(switches::kMaskPilotRendererConfig);
  if (renderer_config_json.empty()) {
    return;
  }

  absl::optional<base::Value::Dict> root =
      base::JSONReader::ReadDict(renderer_config_json);
  if (!root.has_value()) {
    LOG(WARNING) << "MaskPilot renderer config JSON parse failed";
    return;
  }

  const base::Value::Dict* fingerprint = root->FindDict("fingerprint");
  if (!fingerprint) {
    return;
  }

  LoadWebGl(*fingerprint, config);
  LoadCanvas(*fingerprint, config);
  LoadFonts(*fingerprint, config);
  if (const std::string* user_agent = fingerprint->FindString("userAgent");
      user_agent && !user_agent->empty()) {
    config->user_agent = *user_agent;
  }
  LoadClientHints(*fingerprint, config);
  LoadLocale(*fingerprint, config);
  LoadHardware(*fingerprint, config);
  LoadDisplay(*fingerprint, config);
  LoadNetwork(*fingerprint, config);
  LoadWebGpu(*fingerprint, config);
  LoadAudio(*fingerprint, config);
  LoadMedia(*fingerprint, config);
}

void LoadNetworkConfigSwitch(const base::CommandLine* command_line,
                             RuntimeConfig* config) {
  const std::string json =
      command_line->GetSwitchValueASCII(switches::kMaskPilotNetworkConfig);
  if (json.empty()) {
    return;
  }
  auto root = base::JSONReader::ReadDict(json);
  const auto* fingerprint = root ? root->FindDict("fingerprint") : nullptr;
  if (fingerprint) {
    LoadNetwork(*fingerprint, config);
  }
}

RuntimeConfig LoadRuntimeConfig() {
  const base::CommandLine* command_line =
      base::CommandLine::ForCurrentProcess();

  RuntimeConfig config;
  config.profile_id =
      command_line->GetSwitchValueASCII(switches::kMaskPilotProfileId);
  config.config_path =
      command_line->GetSwitchValuePath(switches::kMaskPilotRuntimeConfig);
  LoadRendererConfigSwitch(command_line, &config);
  LoadNetworkConfigSwitch(command_line, &config);

  // A renderer projection is authoritative, even when empty or malformed.
  if (command_line->HasSwitch(switches::kMaskPilotRendererConfig) ||
      config.config_path.empty()) {
    return config;
  }

  std::string json;
  config.config_file_loaded = base::ReadFileToStringWithMaxSize(
      config.config_path, &json, kMaxRuntimeConfigBytes);
  if (!config.config_file_loaded) {
    LOG(WARNING) << "MaskPilot runtime config read failed path="
                 << config.config_path.AsUTF8Unsafe();
    return config;
  }

  absl::optional<base::Value::Dict> root = base::JSONReader::ReadDict(json);
  if (!root.has_value()) {
    LOG(WARNING) << "MaskPilot runtime config JSON parse failed path="
                 << config.config_path.AsUTF8Unsafe();
    return config;
  }

  config.config_file_valid = true;

  if (const std::string* profile_id = root->FindString("profileId");
      profile_id && !profile_id->empty()) {
    config.profile_id = *profile_id;
  }

  const base::Value::Dict* fingerprint = root->FindDict("fingerprint");
  if (!fingerprint) {
    return config;
  }

  if (const std::string* user_agent = fingerprint->FindString("userAgent");
      user_agent && !user_agent->empty()) {
    config.user_agent = *user_agent;
  }
  LoadClientHints(*fingerprint, &config);
  LoadLocale(*fingerprint, &config);
  LoadHardware(*fingerprint, &config);
  LoadFixedLocation(*fingerprint, &config);
  LoadDisplay(*fingerprint, &config);
  LoadNetwork(*fingerprint, &config);
  LoadWebGpu(*fingerprint, &config);
  LoadAudio(*fingerprint, &config);
  LoadMedia(*fingerprint, &config);
  LoadCanvas(*fingerprint, &config);
  LoadFonts(*fingerprint, &config);
  LoadWebGl(*fingerprint, &config);

  return config;
}

}  // namespace

const RuntimeConfig& GetRuntimeConfig() {
  static const base::NoDestructor<RuntimeConfig> config(LoadRuntimeConfig());
  return *config;
}

bool IsEnabled() {
  const RuntimeConfig& config = GetRuntimeConfig();
  return !config.profile_id.empty() && !config.config_path.empty();
}

bool IsWebRtcBlocked() {
  return GetRuntimeConfig().web_rtc_blocked;
}

bool IsLocalPortBlocked(int port) {
  const RuntimeConfig& config = GetRuntimeConfig();
  if (!config.local_port_guard_enabled) {
    return false;
  }
  if (port < 1 || port > 65535 ||
      config.local_port_allowlist_bits.size() != kLocalPortBitmapBytes) {
    return true;
  }
  const auto byte =
      static_cast<uint8_t>(config.local_port_allowlist_bits[port >> 3]);
  return (byte & (1u << (port & 7))) == 0;
}

bool IsWebGpuDisabled() {
  return GetRuntimeConfig().web_gpu_disabled;
}

bool ShouldHideSpeechVoices() {
  return GetRuntimeConfig().empty_speech_voices;
}

bool ShouldHideMediaDevices() {
  return GetRuntimeConfig().empty_media_devices;
}

bool ShouldHidePdfViewer() {
  return GetRuntimeConfig().pdf_viewer_hidden;
}

bool ShouldHideHighSignalApis() {
  return GetRuntimeConfig().high_signal_apis_hidden;
}

bool HasAudioNoise() {
  return GetRuntimeConfig().audio_noise_seed.has_value();
}

float PerturbAudioSample(float value, uint32_t sample_index) {
  const auto seed = GetRuntimeConfig().audio_noise_seed;
  if (!seed || value == 0 || !std::isfinite(value)) {
    return value;
  }
  uint32_t hash = *seed ^ (sample_index + 0x9e3779b9u);
  hash ^= hash >> 16;
  hash *= 0x7feb352du;
  hash ^= hash >> 15;
  hash *= 0x846ca68bu;
  hash ^= hash >> 16;
  const float direction = (hash & 1) ? std::numeric_limits<float>::infinity()
                                     : -std::numeric_limits<float>::infinity();
  const float perturbed = std::nextafter(value, direction);
  return std::isfinite(perturbed) ? perturbed : value;
}

bool HasClientRectsNoise() {
  return GetRuntimeConfig().client_rects_noise_seed.has_value();
}

double ClientRectsNoiseScale(bool vertical) {
  const auto seed = GetRuntimeConfig().client_rects_noise_seed;
  if (!seed) {
    return 1;
  }
  uint32_t hash = *seed ^ (vertical ? 0x85ebca6bu : 0x9e3779b9u);
  hash ^= hash >> 16;
  hash *= 0x7feb352du;
  hash ^= hash >> 15;
  hash *= 0x846ca68bu;
  hash ^= hash >> 16;
  // Half-step buckets avoid an unchanged axis while bounding relative scale.
  return 1 +
         ((static_cast<double>(hash & 0xffffu) + 0.5) / 65536 - 0.5) * 0.000003;
}

absl::optional<std::string> GetUserAgentOverride() {
  const RuntimeConfig& config = GetRuntimeConfig();
  if (config.user_agent.empty()) {
    return absl::nullopt;
  }
  return config.user_agent;
}

absl::optional<UserAgentClientHintsConfig> GetUserAgentClientHintsOverride() {
  const RuntimeConfig& config = GetRuntimeConfig();
  if (!config.client_hints.present) {
    return absl::nullopt;
  }
  return config.client_hints;
}

absl::optional<std::string> GetLocaleLanguageOverride() {
  const RuntimeConfig& config = GetRuntimeConfig();
  if (config.locale_language.empty()) {
    return absl::nullopt;
  }
  return config.locale_language;
}

absl::optional<std::string> GetAcceptLanguagesOverride() {
  const RuntimeConfig& config = GetRuntimeConfig();
  if (config.locale_languages.empty()) {
    return absl::nullopt;
  }
  return base::JoinString(config.locale_languages, ",");
}

absl::optional<std::string> GetTimezoneOverride() {
  const RuntimeConfig& config = GetRuntimeConfig();
  if (config.locale_timezone.empty()) {
    return absl::nullopt;
  }
  return config.locale_timezone;
}

absl::optional<std::string> GetNavigatorPlatformOverride() {
  const RuntimeConfig& config = GetRuntimeConfig();
  if (!config.hardware.platform.empty()) {
    return config.hardware.platform;
  }
  if (config.client_hints.platform.empty()) {
    return absl::nullopt;
  }
  if (config.client_hints.platform == "Windows") {
    return std::string("Win32");
  }
  return config.client_hints.platform;
}

absl::optional<HardwareConfig> GetHardwareConfig() {
  const RuntimeConfig& config = GetRuntimeConfig();
  if (!config.hardware.present) {
    return absl::nullopt;
  }
  return config.hardware;
}

absl::optional<FixedLocationConfig> GetFixedLocationConfig() {
  return GetRuntimeConfig().fixed_location;
}

absl::optional<CanvasNoiseConfig> GetCanvasNoiseConfig() {
  const RuntimeConfig& config = GetRuntimeConfig();
  if (!config.canvas_noise.present ||
      config.canvas_noise.noise_amplitude <= 0) {
    return absl::nullopt;
  }
  return config.canvas_noise;
}

bool HasFontAllowlist() {
  return !GetRuntimeConfig().font_expected_families.empty();
}

bool IsFontFamilyAllowed(const std::string& family) {
  const RuntimeConfig& config = GetRuntimeConfig();
  if (config.font_expected_families.empty()) {
    return true;
  }

  std::string trimmed = TrimConfigString(family);
  std::string lowered = base::ToLowerASCII(trimmed);
  if (lowered == "serif" || lowered == "sans-serif" || lowered == "monospace" ||
      lowered == "cursive" || lowered == "fantasy" || lowered == "system-ui" ||
      lowered == "ui-serif" || lowered == "ui-sans-serif" ||
      lowered == "ui-monospace" || lowered == "ui-rounded" ||
      lowered == "emoji" || lowered == "math" || lowered == "fangsong") {
    return true;
  }

  for (const std::string& allowed : config.font_expected_families) {
    if (base::EqualsCaseInsensitiveASCII(trimmed, allowed)) {
      return true;
    }
  }
  return false;
}

absl::optional<WebGlParameterOverride> GetWebGlParameterOverride(
    const std::string& name) {
  const RuntimeConfig& config = GetRuntimeConfig();
  for (const WebGlParameterOverride& override :
       config.webgl_parameter_overrides) {
    if (override.name == name) {
      return override;
    }
  }
  return absl::nullopt;
}

std::string GetRendererConfigSwitchValue() {
  const RuntimeConfig& config = GetRuntimeConfig();
  if (config.webgl_parameter_overrides.empty() &&
      !config.canvas_noise.present && config.user_agent.empty() &&
      config.locale_language.empty() && config.locale_languages.empty() &&
      config.locale_timezone.empty() && !config.hardware.present &&
      !config.client_hints.present && !config.display.present &&
      config.font_expected_families.empty() && !config.web_rtc_blocked &&
      !config.web_gpu_disabled && !config.audio_noise_seed &&
      !config.empty_speech_voices && !config.empty_media_devices &&
      !config.client_rects_noise_seed && !config.high_signal_apis_hidden) {
    // Keep a managed child from falling back to the full browser input file.
    if (!config.config_path.empty()) {
      return R"({"fingerprint":{}})";
    }
    return std::string();
  }

  base::Value::Dict fingerprint;
  if (config.empty_speech_voices || config.empty_media_devices ||
      config.high_signal_apis_hidden) {
    base::Value::Dict media;
    if (config.empty_speech_voices) {
      media.Set("speechVoices", "empty");
    }
    if (config.empty_media_devices) {
      media.Set("mediaDevices", "empty");
    }
    if (config.high_signal_apis_hidden) {
      media.Set("highSignalApis", "hidden");
    }
    fingerprint.Set("media", std::move(media));
  }
  if (config.audio_noise_seed) {
    base::Value::Dict audio;
    audio.Set("policy", "stable");
    audio.Set("noiseSeed", static_cast<int>(*config.audio_noise_seed));
    fingerprint.Set("audio", std::move(audio));
  }
  if (config.web_gpu_disabled) {
    base::Value::Dict webgpu;
    webgpu.Set("policy", "disabled");
    fingerprint.Set("webgpu", std::move(webgpu));
  }
  if (config.web_rtc_blocked) {
    base::Value::Dict network;
    network.Set("webRtc", "block");
    fingerprint.Set("network", std::move(network));
  }
  if (!config.user_agent.empty()) {
    fingerprint.Set("userAgent", config.user_agent);
  }
  if (config.client_hints.present) {
    base::Value::Dict client_hints;
    client_hints.Set("platform", config.client_hints.platform);
    fingerprint.Set("clientHints", std::move(client_hints));
  }
  if (!config.locale_language.empty() || !config.locale_languages.empty() ||
      !config.locale_timezone.empty()) {
    base::Value::Dict locale;
    locale.Set("language", config.locale_language);
    locale.Set("timezone", config.locale_timezone);
    base::Value::List languages;
    for (const std::string& language : config.locale_languages) {
      languages.Append(language);
    }
    locale.Set("languages", std::move(languages));
    fingerprint.Set("locale", std::move(locale));
  }
  if (config.display.present) {
    base::Value::Dict display;
    display.Set("width", config.display.width);
    display.Set("height", config.display.height);
    display.Set("deviceScaleFactor", config.display.device_scale_factor);
    fingerprint.Set("display", std::move(display));
  }
  if (config.hardware.present) {
    base::Value::Dict hardware;
    if (config.hardware.cpu_cores > 0) {
      hardware.Set("cpuCores", static_cast<double>(config.hardware.cpu_cores));
    }
    if (config.hardware.memory_gb > 0) {
      hardware.Set("memoryGb", static_cast<double>(config.hardware.memory_gb));
    }
    if (!config.hardware.platform.empty()) {
      hardware.Set("platform", config.hardware.platform);
    }
    fingerprint.Set("hardware", std::move(hardware));
  }

  if (!config.webgl_parameter_overrides.empty()) {
    base::Value::Dict expected_parameters;
    for (const WebGlParameterOverride& override :
         config.webgl_parameter_overrides) {
      switch (override.type) {
        case WebGlParameterOverride::Type::kBool:
          expected_parameters.Set(override.name, override.bool_value);
          break;
        case WebGlParameterOverride::Type::kDouble:
          expected_parameters.Set(override.name, override.double_value);
          break;
        case WebGlParameterOverride::Type::kInt:
          expected_parameters.Set(override.name, override.int_value);
          break;
        case WebGlParameterOverride::Type::kString:
          expected_parameters.Set(override.name, override.string_value);
          break;
      }
    }
    base::Value::Dict webgl;
    webgl.Set("expectedParameters", std::move(expected_parameters));
    fingerprint.Set("webgl", std::move(webgl));
  }

  if (config.canvas_noise.present) {
    base::Value::Dict canvas;
    canvas.Set("noiseSeed",
               static_cast<double>(config.canvas_noise.noise_seed));
    canvas.Set("noiseAmplitude", config.canvas_noise.noise_amplitude);
    fingerprint.Set("canvas", std::move(canvas));
  }

  if (!config.font_expected_families.empty() ||
      config.client_rects_noise_seed) {
    base::Value::Dict fonts;
    base::Value::List expected_families;
    for (const std::string& family : config.font_expected_families) {
      expected_families.Append(family);
    }
    fonts.Set("expectedFamilies", std::move(expected_families));
    if (config.client_rects_noise_seed) {
      base::Value::Dict rects;
      rects.Set("policy", "stable-noise");
      rects.Set("noiseSeed", static_cast<int>(*config.client_rects_noise_seed));
      fonts.Set("clientRects", std::move(rects));
    }
    fingerprint.Set("fonts", std::move(fonts));
  }

  base::Value::Dict root;
  root.Set("fingerprint", std::move(fingerprint));

  std::string json;
  if (!base::JSONWriter::Write(root, &json)) {
    return std::string();
  }
  return json;
}

std::string GetNetworkConfigSwitchValue() {
  const RuntimeConfig& config = GetRuntimeConfig();
  if (!config.local_port_guard_enabled) {
    return {};
  }
  const std::string bits = config.local_port_allowlist_bits.empty()
                               ? std::string(kLocalPortBitmapBytes, '\0')
                               : config.local_port_allowlist_bits;
  base::Value::Dict guard;
  guard.Set("policy", "block-localhost");
  guard.Set("allowlistBitmap", base::Base64Encode(bits));
  base::Value::Dict network;
  network.Set("portGuard", std::move(guard));
  base::Value::Dict fingerprint;
  fingerprint.Set("network", std::move(network));
  base::Value::Dict root;
  root.Set("fingerprint", std::move(fingerprint));
  std::string json;
  if (!base::JSONWriter::Write(root, &json)) {
    return {};
  }
  return json;
}

void LogRuntimeConfigMarker() {
  const RuntimeConfig& config = GetRuntimeConfig();
  // Local-only safety gate: no coordinates or upload-enabled telemetry.
  LOCAL_HISTOGRAM_BOOLEAN("MaskPilot.Geolocation.FixedProvider",
                          config.fixed_location.has_value());
  if (config.profile_id.empty() && config.config_path.empty()) {
    return;
  }

  LOG(INFO) << "MaskPilot runtime bridge enabled"
            << " profile_id=" << config.profile_id
            << " config_path=" << config.config_path.AsUTF8Unsafe()
            << " config_loaded=" << config.config_file_loaded
            << " config_valid=" << config.config_file_valid
            << " user_agent_override=" << !config.user_agent.empty()
            << " client_hints_override=" << config.client_hints.present
            << " locale_override=" << !config.locale_languages.empty()
            << " timezone_override=" << !config.locale_timezone.empty()
            << " hardware_override=" << config.hardware.present
            << " canvas_noise=" << config.canvas_noise.present
            << " webgl_parameter_overrides="
            << config.webgl_parameter_overrides.size();
}

}  // namespace maskpilot
