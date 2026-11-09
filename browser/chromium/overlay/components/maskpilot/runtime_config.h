#ifndef COMPONENTS_MASKPILOT_RUNTIME_CONFIG_H_
#define COMPONENTS_MASKPILOT_RUNTIME_CONFIG_H_

#include <cstdint>
#include <string>
#include <vector>

#include "base/files/file_path.h"
#include "third_party/abseil-cpp/absl/types/optional.h"

namespace maskpilot {

struct UserAgentBrand {
  UserAgentBrand();
  UserAgentBrand(const UserAgentBrand& other);
  UserAgentBrand& operator=(const UserAgentBrand& other);
  ~UserAgentBrand();

  std::string brand;
  std::string version;
};

struct UserAgentClientHintsConfig {
  UserAgentClientHintsConfig();
  UserAgentClientHintsConfig(const UserAgentClientHintsConfig& other);
  UserAgentClientHintsConfig& operator=(
      const UserAgentClientHintsConfig& other);
  ~UserAgentClientHintsConfig();

  bool present = false;
  std::vector<UserAgentBrand> brands;
  std::string platform;
  std::string platform_version;
  bool has_platform_version = false;
  std::string architecture;
  bool has_architecture = false;
  std::string bitness;
  bool has_bitness = false;
  bool mobile = false;
  bool has_mobile = false;
};

struct WebGlParameterOverride {
  enum class Type {
    kBool,
    kDouble,
    kInt,
    kString,
  };

  WebGlParameterOverride();
  WebGlParameterOverride(const WebGlParameterOverride& other);
  WebGlParameterOverride& operator=(const WebGlParameterOverride& other);
  ~WebGlParameterOverride();

  std::string name;
  Type type = Type::kString;
  bool bool_value = false;
  double double_value = 0;
  int int_value = 0;
  std::string string_value;
};

struct CanvasNoiseConfig {
  CanvasNoiseConfig();
  CanvasNoiseConfig(const CanvasNoiseConfig& other);
  CanvasNoiseConfig& operator=(const CanvasNoiseConfig& other);
  ~CanvasNoiseConfig();

  bool present = false;
  uint32_t noise_seed = 0;
  int noise_amplitude = 0;
};

struct HardwareConfig {
  HardwareConfig();
  HardwareConfig(const HardwareConfig& other);
  HardwareConfig& operator=(const HardwareConfig& other);
  ~HardwareConfig();

  bool present = false;
  uint32_t cpu_cores = 0;
  float memory_gb = 0;
  std::string platform;
};

struct FixedLocationConfig {
  double latitude = 0;
  double longitude = 0;
  double accuracy = 0;
};

struct DisplayConfig {
  bool present = false;
  int width = 0;
  int height = 0;
  double device_scale_factor = 1;
};

struct RuntimeConfig {
  RuntimeConfig();
  RuntimeConfig(const RuntimeConfig& other);
  RuntimeConfig& operator=(const RuntimeConfig& other);
  ~RuntimeConfig();

  std::string profile_id;
  base::FilePath config_path;
  bool config_file_loaded = false;
  bool config_file_valid = false;
  std::string user_agent;
  UserAgentClientHintsConfig client_hints;
  std::string locale_language;
  std::vector<std::string> locale_languages;
  std::string locale_timezone;
  HardwareConfig hardware;
  absl::optional<FixedLocationConfig> fixed_location;
  DisplayConfig display;
  bool web_rtc_blocked = false;
  bool local_port_guard_enabled = false;
  std::string local_port_allowlist_bits;
  bool web_gpu_disabled = false;
  bool empty_speech_voices = false;
  bool empty_media_devices = false;
  bool pdf_viewer_hidden = false;
  bool high_signal_apis_hidden = false;
  absl::optional<uint32_t> audio_noise_seed;
  absl::optional<uint32_t> client_rects_noise_seed;
  CanvasNoiseConfig canvas_noise;
  std::vector<std::string> font_expected_families;
  std::vector<WebGlParameterOverride> webgl_parameter_overrides;
};

const RuntimeConfig& GetRuntimeConfig();
absl::optional<FixedLocationConfig> GetFixedLocationConfig();
bool IsEnabled();
bool IsWebRtcBlocked();
bool IsLocalPortBlocked(int port);
bool IsWebGpuDisabled();
bool ShouldHideSpeechVoices();
bool ShouldHideMediaDevices();
bool ShouldHidePdfViewer();
bool ShouldHideHighSignalApis();
bool HasAudioNoise();
float PerturbAudioSample(float value, uint32_t sample_index);
bool HasClientRectsNoise();
double ClientRectsNoiseScale(bool vertical);
absl::optional<std::string> GetUserAgentOverride();
absl::optional<UserAgentClientHintsConfig> GetUserAgentClientHintsOverride();
absl::optional<std::string> GetLocaleLanguageOverride();
absl::optional<std::string> GetAcceptLanguagesOverride();
absl::optional<std::string> GetTimezoneOverride();
absl::optional<std::string> GetNavigatorPlatformOverride();
absl::optional<HardwareConfig> GetHardwareConfig();
absl::optional<CanvasNoiseConfig> GetCanvasNoiseConfig();
bool HasFontAllowlist();
bool IsFontFamilyAllowed(const std::string& family);
absl::optional<WebGlParameterOverride> GetWebGlParameterOverride(
    const std::string& name);
std::string GetRendererConfigSwitchValue();
std::string GetNetworkConfigSwitchValue();
void LogRuntimeConfigMarker();

}  // namespace maskpilot

#endif  // COMPONENTS_MASKPILOT_RUNTIME_CONFIG_H_
