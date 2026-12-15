const mongoose = require('mongoose');
const env = require('./env');

let isConnected = false;

async function connectDatabase() {
  if (isConnected && mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(env.mongoUri, {
    dbName: env.mongoDbName,
    autoIndex: true,
  });

  isConnected = true;
  console.log(`[DB] Connected to MongoDB (${env.mongoDbName})`);
  return mongoose.connection;
}

function getMongoClient() {
  if (mongoose.connection.readyState !== 1) {
    throw new Error('MongoDB connection is not active');
  }
  return mongoose.connection.getClient();
}

async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    isConnected = false;
  }
}

module.exports = {
  connectDatabase,
  getMongoClient,
  disconnectDatabase,
};
