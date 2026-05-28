module.exports = {
  apps: [{
    name: 'vibecoding',
    script: 'server.js',
    cwd: '/home/attauhid/vibecoding/backend',
    interpreter: '/home/attauhid/.nvm/versions/node/v25.9.0/bin/node',
    env: {
      NODE_ENV: 'production',
      PATH: '/home/attauhid/.nvm/versions/node/v25.9.0/bin:/usr/local/bin:/usr/bin:/bin'
    },
    watch: false,
    max_memory_restart: '300M'
  }]
}
