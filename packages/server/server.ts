import express from "express";
import { createServer } from "http";
import path from "path";

const PORT = 3000;
const app = express();
const server = createServer(app);

app.use(express.static(path.join(__dirname, "../", "client", "build")));

app.get("*", (req, res) => {
  res.sendFile(
    path.join(path.dirname(__filename), "../", "client", "build", "index.html")
  );
});

server.listen(PORT, () => {
  console.log(`Server listening on port: ${PORT} 🚀`);
});
