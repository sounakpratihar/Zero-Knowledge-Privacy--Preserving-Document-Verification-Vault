/* eslint-disable no-restricted-globals */
import * as snarkjs from 'snarkjs';

/**
 * Dedicated Web Worker for non-blocking Groth16 ZK-SNARK proof generation
 * and local verification using compiled WebAssembly (.wasm) and proving keys (.zkey).
 */
self.onmessage = async (event) => {
  const { id, action, circuitType, input, proof, publicSignals } = event.data;

  try {
    if (action === 'PROVE') {
      const origin = self.location.origin;
      const wasmUrl = `${origin}/zk/${circuitType}/${circuitType}.wasm`;
      const zkeyUrl = `${origin}/zk/${circuitType}/${circuitType}_final.zkey`;

      self.postMessage({ id, status: 'progress', stage: 'Loading WebAssembly witness generator & Groth16 proving key...' });
      const start = performance.now();

      self.postMessage({ id, status: 'progress', stage: 'Computing ZK witness & generating Groth16 proof in Web Worker...' });
      const result = await snarkjs.groth16.fullProve(input, wasmUrl, zkeyUrl);

      const elapsedMs = Math.round(performance.now() - start);
      self.postMessage({
        id,
        status: 'success',
        proof: result.proof,
        publicSignals: result.publicSignals.map(String),
        elapsedMs,
      });
      return;
    }

    if (action === 'VERIFY_LOCAL') {
      const origin = self.location.origin;
      const vkeyUrl = `${origin}/zk/${circuitType}/verification_key.json`;
      const vkeyResp = await fetch(vkeyUrl);
      if (!vkeyResp.ok) {
        throw new Error(`Failed to fetch verification key for ${circuitType}`);
      }
      const vKey = await vkeyResp.json();
      const verified = await snarkjs.groth16.verify(vKey, publicSignals, proof);
      self.postMessage({
        id,
        status: 'success',
        verified,
      });
      return;
    }

    throw new Error(`Unsupported worker action: ${action}`);
  } catch (err) {
    self.postMessage({
      id,
      status: 'error',
      error: err?.message || 'ZK-SNARK computation failed in Web Worker',
    });
  }
};
