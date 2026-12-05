// Copies each 128-frame mic quantum (mono, context rate) to the main thread, which downsamples it to 16 kHz PCM.
class PcmCapture extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0]?.[0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('pcm-capture', PcmCapture);
