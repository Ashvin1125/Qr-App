import { createApp } from './app.js';
import { config } from './config.js';

const app = createApp();

app.listen(config.port, config.host, () => {
  console.log(
    `[${config.serviceName}] listening on http://${config.host}:${config.port}${config.apiPrefix}`,
  );
});
