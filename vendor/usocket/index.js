// This module replaces the npm package usocket. dbus-next lists usocket as an optional dependency.
// The npm package is native code. npm compiles it for Node.js, and Electron cannot load the result.
// It also installs node-gyp 7, request and other packages that have no support.
//
// This replacement gives dbus-next a socket of Node.js. The socket cannot send file descriptors.
// The app does not send them. package.json connects this module in "dependencies" and "overrides".
const net = require('net');

exports.USocket = function USocket({ path }) {
  return net.createConnection({ path });
};
