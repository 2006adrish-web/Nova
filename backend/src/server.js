const http = require("http");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const express = require("express");
const { Server } = require("socket.io");
const env = require("./config/env");
const connectDatabase = require("./config/db");
const authRoutes = require("./routes/auth.routes");
const userRoutes = require("./routes/user.routes");
const postRoutes = require("./routes/post.routes");
const storyRoutes = require("./routes/story.routes");
const chatRoutes = require("./routes/chat.routes");
const notificationRoutes = require("./routes/notification.routes");
const { authenticateSocket } = require("./middleware/auth");
const { userRoom } = require("./services/realtime");

function isAllowedOrigin(origin) {
  return !origin || env.frontendOrigins.includes(origin);
}

async function startServer() {
  await connectDatabase();

  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin(origin, callback) {
        if (isAllowedOrigin(origin)) {
          callback(null, true);
          return;
        }

        callback(new Error("Origin not allowed by Nova backend."));
      },
      credentials: true
    }
  });

  io.use(authenticateSocket);
  io.on("connection", (socket) => {
    socket.join(userRoom(socket.data.user._id));
  });

  app.set("io", io);
  app.use(
    cors({
      origin(origin, callback) {
        if (isAllowedOrigin(origin)) {
          callback(null, true);
          return;
        }

        callback(new Error("Origin not allowed by Nova backend."));
      },
      credentials: true
    })
  );
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.get("/api/health", (req, res) => {
    res.json({
      ok: true
    });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/users", userRoutes);
  app.use("/api/posts", postRoutes);
  app.use("/api/stories", storyRoutes);
  app.use("/api/chats", chatRoutes);
  app.use("/api/notifications", notificationRoutes);

  app.use((error, req, res, next) => {
    console.error(error);

    if (res.headersSent) {
      next(error);
      return;
    }

    const statusCode = error.statusCode || 500;
    res.status(statusCode).json({
      message: error.message || "Nova backend encountered an unexpected error."
    });
  });

  server.listen(env.port, () => {
    console.log(`Nova backend listening on port ${env.port}`);
  });
}

startServer().catch((error) => {
  console.error("Failed to start Nova backend:", error);
  process.exit(1);
});
