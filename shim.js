// photon-realtime is packaged for Node; give it the bits it expects in a browser. relay.js cleans this up again.
var module = { exports: {} }; var exports = module.exports; function require() { return window.WebSocket; }
