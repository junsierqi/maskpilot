// Muted native synthesis requires an actual usable OS output route.
export function mutedSpeechProbe(kind, voiceURI) {
  const synthesis = speechSynthesis, events = [], states = {};
  const selectedVoice = voiceURI === undefined ? undefined : synthesis.getVoices().find(voice => voice.voiceURI === voiceURI);
  if (voiceURI !== undefined && !selectedVoice) throw new Error("Selected native voice is unavailable.");
  const state = () => ({ pending: synthesis.pending, speaking: synthesis.speaking, paused: synthesis.paused });
  states.before = state();
  let receiverError, invalidError;
  try { synthesis.speak.call({}, new SpeechSynthesisUtterance("Receiver control")); } catch (error) { receiverError = error.name; }
  try { synthesis.speak({}); } catch (error) { invalidError = error.name; }
  return new Promise(resolve => {
    let settled = false;
    const finish = (reason) => {
      if (settled) return; settled = true; clearTimeout(timer);
      states.final = state(); synthesis.cancel();
      resolve({ kind, reason, events, states, receiverError, invalidError, userActivation: navigator.userActivation.hasBeenActive,
        voices: synthesis.getVoices().length, volumes: window.speechAuditUtterances.map(value => value.volume) });
    };
    const timer = setTimeout(() => finish("bounded-timeout"), 7000);
    const texts = kind === "single" ? ["Native muted speech."] : ["Native muted queue control. ".repeat(60), "Native queued second."];
    window.speechAuditUtterances = texts.map(text => {
      const utterance = new SpeechSynthesisUtterance(text); utterance.volume = 0; utterance.rate = kind === "single" ? 10 : 1;
      utterance.lang = "en-US";
      if (selectedVoice) {
        utterance.voice = selectedVoice; utterance.lang = selectedVoice.lang;
      }
      return utterance;
    });
    window.speechAuditUtterances.forEach((utterance, index) => {
      for (const type of ["start", "end", "error", "pause", "resume", "boundary"]) utterance.addEventListener(type, event => {
        events.push({ index, type, error: event.error, charIndex: event.charIndex, elapsedTime: event.elapsedTime,
          native: event instanceof SpeechSynthesisEvent, trusted: event.isTrusted, sameUtterance: event.utterance === utterance });
        states[type + index] = state();
        if (kind === "single" && ["end", "error"].includes(type)) setTimeout(() => finish(type), 20);
        if (kind === "queue" && index === 0) {
          if (type === "start") synthesis.pause();
          if (type === "pause") setTimeout(() => synthesis.resume(), 50);
          if (type === "resume") { synthesis.cancel(); setTimeout(() => finish("cancelled-after-resume"), 200); }
          if (type === "error") setTimeout(() => finish("native-error"), 250);
        }
      });
    });
    window.speechAuditUtterances.forEach(utterance => synthesis.speak(utterance));
    states.enqueued = state();
  });
}
