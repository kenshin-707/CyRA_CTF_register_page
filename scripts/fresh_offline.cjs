// Preload in Node test workers to refuse outbound TCP beyond loopback.
const net = require('node:net');
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const opts = net._normalizeArgs(args)[0];
  if (!opts.path && !['localhost', '127.0.0.1', '::1', undefined].includes(opts.host))
    throw Error('External connection disabled during offline tests');
  return connect.apply(this, args);
};
