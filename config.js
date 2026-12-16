// Chess Roulette settings.
// photonAppId: your Photon "Realtime" App ID from https://dashboard.photonengine.com
// region: everyone must be on the same region to see each other (eu, us, usw, asia, jp, sa, kr, in, au, cae).
window.CR_CONFIG = {
  // Our own game server, like 'wss://name.example.com/play'. Empty = use Photon only.
  // If it does not answer, the game uses Photon by itself.
  server: 'wss://chess.tail77ec52.ts.net/play',
  photonAppId: '0057c578-1521-4a1f-a3fb-efdfe3fc5fdd',
  region: 'eu',
  appVersion: '1.0',
  // Leaderboard: paste the firebaseConfig values from your Firebase project here.
  // Leave apiKey empty to switch the leaderboard off.
  firebase: {
    apiKey: 'AIzaSyDFzMEVk_Q8LdwMFSl_AWg_nC40JUADLuE',
    authDomain: 'chess-roulette-5415a.firebaseapp.com',
    projectId: 'chess-roulette-5415a',
    appId: '1:788793263817:web:52c450cf150ba6a4d72f18',
  },
};
