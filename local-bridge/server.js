import { startBridgeServer } from './bridgeServer.js';

const PORT = Number(process.env.PORT) || 9100;

startBridgeServer({ port: PORT }).catch((error) => {
  console.error('Failed to start ShopToolsHub Local Bridge:', error);
  process.exit(1);
});
