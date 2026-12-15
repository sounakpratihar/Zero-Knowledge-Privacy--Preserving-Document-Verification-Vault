const fs = require('fs');
const path = require('path');
const { CircomRunner, bindings } = require('circom2');

const ROOT = path.resolve(__dirname, '..');
const CIRCUITS_DIR = path.join(ROOT, 'circuits');
const BUILD_DIR = path.join(CIRCUITS_DIR, 'build');

const CIRCUITS = [
  { name: 'age_verification', file: 'age_verification/age_verification.circom' },
  { name: 'identity_verification', file: 'identity_verification/identity_verification.circom' },
  { name: 'accreditation_verification', file: 'accreditation_verification/accreditation_verification.circom' },
  { name: 'eligibility_verification', file: 'eligibility_verification/eligibility_verification.circom' },
];

async function compileCircuit(circuit) {
  const relSrcPath = `circuits/${circuit.file}`;
  const relOutDir = `circuits/build/${circuit.name}`;
  const absOutDir = path.join(BUILD_DIR, circuit.name);
  fs.mkdirSync(absOutDir, { recursive: true });

  console.log(`\n[Compile] ${circuit.name} (${relSrcPath})`);

  const circomWasmPath = require.resolve('circom2/circom.wasm', { paths: [ROOT] });
  const wasmBytes = fs.readFileSync(circomWasmPath);

  const runner = new CircomRunner({
    args: [relSrcPath, '--r1cs', '--wasm', '--sym', '-o', relOutDir],
    env: process.env,
    preopens: { '.': '.' },
    bindings: {
      ...bindings,
      fs,
    },
  });

  await runner.execute(wasmBytes);

  const nestedWasm = path.join(absOutDir, `${circuit.name}_js`, `${circuit.name}.wasm`);
  const flatWasm = path.join(absOutDir, `${circuit.name}.wasm`);
  if (fs.existsSync(nestedWasm)) {
    fs.copyFileSync(nestedWasm, flatWasm);
  }

  if (!fs.existsSync(flatWasm) || !fs.existsSync(path.join(absOutDir, `${circuit.name}.r1cs`))) {
    throw new Error(`Compilation output missing for ${circuit.name}`);
  }
  console.log(`[OK] ${circuit.name} compiled to ${absOutDir}`);
}

async function compileAll() {
  // Clean any accidental artifacts inside source folders
  for (const c of CIRCUITS) {
    const srcFolder = path.join(CIRCUITS_DIR, c.name);
    for (const ext of ['.r1cs', '.sym']) {
      const stray = path.join(srcFolder, `${c.name}${ext}`);
      if (fs.existsSync(stray)) fs.unlinkSync(stray);
    }
  }

  fs.mkdirSync(BUILD_DIR, { recursive: true });
  console.log('=== Compiling Circom ZK-SNARK Circuits ===');
  for (const circuit of CIRCUITS) {
    await compileCircuit(circuit);
  }
  console.log('\nAll 4 circuits compiled successfully.');
}

compileAll().catch((err) => {
  console.error('Compilation failed:', err);
  process.exit(1);
});
