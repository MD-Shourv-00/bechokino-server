import express, { type Express } from "express";
import cors from "cors";

const app: Express = express();

app.use(cors());
app.use(express.json());

// API routes will be mounted here when backend modules are introduced.

export default app;