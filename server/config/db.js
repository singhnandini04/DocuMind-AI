import mongoose from "mongoose";

export default async function connectDB() {
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  const topology = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!topology.setName && topology.msg !== "isdbgrid") {
    await mongoose.disconnect();
    throw new Error("Session transactions require a MongoDB replica set or sharded cluster.");
  }
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
}
