// PM2 reference — แต่ละ service เป็น process แยก (restart ตัวเดียวไม่กระทบตัวอื่น)
// dev/prototype: รันด้วย tsx ตรงๆ ตามนี้
// production: แนะนำ build เป็น dist/*.js ก่อน (tsc) แล้วชี้ script ไปที่ไฟล์ที่ build แล้ว
//
// Windows persistence (รัน PM2 ใหม่อัตโนมัติหลัง reboot):
//   npm i -g pm2 pm2-windows-startup
//   pm2 start ecosystem.config.cjs
//   pm2 save
//   pm2-startup install

const tsx = './node_modules/tsx/dist/cli.mjs';

module.exports = {
  apps: [
    { name: 'mbax-core', script: tsx, args: 'src/core/server.ts', interpreter: 'node' },
    { name: 'mbax-facebook', script: tsx, args: 'src/facebook/server.ts', interpreter: 'node' },
    { name: 'mbax-tiktok', script: tsx, args: 'src/tiktok/server.ts', interpreter: 'node' },
    { name: 'mbax-portal', script: tsx, args: 'src/portal/server.ts', interpreter: 'node' },
  ],
};
