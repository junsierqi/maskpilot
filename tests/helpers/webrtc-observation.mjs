export async function observePeers(policy, iceServers = []) {
  const result = { nativeConstructor: RTCPeerConnection.toString().includes("[native code]"), candidates: [[], []] };
  try { new RTCPeerConnection({ iceTransportPolicy: "invalid" }); } catch (error) { result.invalidPolicy = error.name; }
  const peers = []; let channel;
  async function gathered(peer) {
    const deadline = Date.now() + 2000;
    while (peer.iceGatheringState !== "complete" && Date.now() < deadline) await new Promise(done => setTimeout(done, 25));
  }
  try {
    peers.push(new RTCPeerConnection({ iceTransportPolicy: policy, iceServers }), new RTCPeerConnection({ iceTransportPolicy: policy, iceServers }));
    for (const peer of peers) {
      peer.setConfiguration({ ...peer.getConfiguration(), iceTransportPolicy: policy });
    }
    try { peers[0].setConfiguration({ iceTransportPolicy: "invalid" }); } catch (error) { result.invalidSetPolicy = error.name; }
    for (const [index, peer] of peers.entries()) peer.onicecandidate = event => { if (event.candidate) result.candidates[index].push(event.candidate.type); };
    result.effectivePolicy = peers.map(peer => peer.getConfiguration().iceTransportPolicy);
    result.roundTrip = false;
    peers[1].ondatachannel = event => { event.channel.onmessage = message => { if (message.data === "relay-audit") event.channel.send("relay-ack"); }; };
    channel = peers[0].createDataChannel("relay-audit");
    channel.onopen = () => channel.send("relay-audit"); channel.onmessage = message => { if (message.data === "relay-ack") result.roundTrip = true; };
    await peers[0].setLocalDescription(await peers[0].createOffer()); await gathered(peers[0]);
    await peers[1].setRemoteDescription(peers[0].localDescription);
    await peers[1].setLocalDescription(await peers[1].createAnswer()); await gathered(peers[1]);
    await peers[0].setRemoteDescription(peers[1].localDescription);
    const deadline = Date.now() + 3000;
    while (!result.roundTrip && Date.now() < deadline) await new Promise(done => setTimeout(done, 25));
    result.connectionState = peers.map(peer => peer.connectionState);
    const stats = await peers[0].getStats(), transport = [...stats.values()].find(item => item.type === "transport" && item.selectedCandidatePairId);
    const pair = transport && stats.get(transport.selectedCandidatePairId);
    result.selectedPair = pair ? { localType: stats.get(pair.localCandidateId)?.candidateType, remoteType: stats.get(pair.remoteCandidateId)?.candidateType } : null;
    return result;
  } finally { channel?.close(); for (const peer of peers) peer.close(); }
}
