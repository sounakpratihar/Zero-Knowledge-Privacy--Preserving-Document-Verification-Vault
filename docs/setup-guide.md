# Setup & Execution Guide

## Prerequisites
- **Node.js** >= 20 (tested on Node v22.15.0)
- **MongoDB** >= 7.0 running locally on `127.0.0.1:27017` (tested on MongoDB 8.0 Community)

## 1. Install Dependencies
From the repository root:
```bash
npm install
npm --prefix backend install
npm --prefix frontend install
```

## 2. Configure Environment Variables
Copy `.env.example` to `backend/.env` and customize secrets:
```bash
cp .env.example backend/.env
```
Generate a 96-byte base64 local CSFLE master key for development:
```bash
node -e "console.log(require('crypto').randomBytes(96).toString('base64'))"
```
Paste it into `CSFLE_LOCAL_MASTER_KEY=` inside `backend/.env` (or configure `KMS_PROVIDER=aws` / `KMS_PROVIDER=vault` for external KMS).

## 3. Compile Circom Circuits & Generate Groth16 Keys
```bash
npm run compile:circuits
npm run setup:keys
```
This compiles all 4 circuits into R1CS + WASM, runs the BN128 Powers of Tau setup, verifies each `.zkey`, and publishes `.wasm` + `_final.zkey` to `frontend/public/zk/` and `verification_key.json` to `backend/src/crypto/keys/`.

## 4. Run Tests
```bash
npm run test:circuits
npm run test:backend
```

## 5. Run the Application Locally
Start Backend (port `5000`):
```bash
cd backend
npm run dev
```
Start Frontend (port `5173`):
```bash
cd frontend
npm run dev
```
Open `http://localhost:5173`.
The first registered user can select `Admin` to bootstrap the initial administrator account; subsequent users register as `User` or `Organization`.
