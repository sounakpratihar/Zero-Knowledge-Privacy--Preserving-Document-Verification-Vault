import { useState, useRef, useEffect, useCallback } from 'react';

export function useZkWorker() {
  const workerRef = useRef(null);
  const [status, setStatus] = useState('idle'); // idle | working | done | error
  const [stage, setStage] = useState('');
  const [error, setError] = useState(null);

  useEffect(() => {
    const worker = new Worker(new URL('../workers/zkProof.worker.js', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const generateProof = useCallback((circuitType, input) => {
    return new Promise((resolve, reject) => {
      const worker = workerRef.current;
      if (!worker) {
        reject(new Error('ZK Web Worker is not initialized'));
        return;
      }

      const taskId = crypto.randomUUID();
      setStatus('working');
      setStage('Starting Web Worker...');
      setError(null);

      const handleMessage = (event) => {
        const msg = event.data;
        if (msg.id !== taskId) return;

        if (msg.status === 'progress') {
          setStage(msg.stage);
          return;
        }

        worker.removeEventListener('message', handleMessage);
        if (msg.status === 'success') {
          setStatus('done');
          setStage(`Proof generated in ${msg.elapsedMs} ms`);
          resolve({
            proof: msg.proof,
            publicSignals: msg.publicSignals,
            elapsedMs: msg.elapsedMs,
          });
        } else {
          setStatus('error');
          setStage('');
          setError(msg.error);
          reject(new Error(msg.error));
        }
      };

      worker.addEventListener('message', handleMessage);
      worker.postMessage({
        id: taskId,
        action: 'PROVE',
        circuitType,
        input,
      });
    });
  }, []);

  const verifyProofLocally = useCallback((circuitType, proof, publicSignals) => {
    return new Promise((resolve, reject) => {
      const worker = workerRef.current;
      if (!worker) {
        reject(new Error('ZK Web Worker is not initialized'));
        return;
      }

      const taskId = crypto.randomUUID();
      const handleMessage = (event) => {
        const msg = event.data;
        if (msg.id !== taskId) return;
        worker.removeEventListener('message', handleMessage);
        if (msg.status === 'success') {
          resolve(msg.verified);
        } else {
          reject(new Error(msg.error));
        }
      };

      worker.addEventListener('message', handleMessage);
      worker.postMessage({
        id: taskId,
        action: 'VERIFY_LOCAL',
        circuitType,
        proof,
        publicSignals,
      });
    });
  }, []);

  return {
    status,
    stage,
    error,
    generateProof,
    verifyProofLocally,
  };
}
