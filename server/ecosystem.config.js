/** PM2 配置：数据库等敏感项请用 /root/yijing.env 注入，不要写死在仓库里 */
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
      },
    },
  ],
};
