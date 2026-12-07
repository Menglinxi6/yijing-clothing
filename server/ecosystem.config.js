module.exports = {
  apps: [
    {
      name: "yijing",
      script: "index.js",
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "400M",
      env: {
        NODE_ENV: "production",
        DB_HOST: "127.0.0.1",
        DB_PORT: "3306",
        DB_USER: "root",
        DB_PASSWORD: "root",
        DB_NAME: "yijing_clothing",
      },
    },
  ],
};
