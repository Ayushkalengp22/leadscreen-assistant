import { createApp } from './app';
import { config } from './lib/config';

createApp().listen(config.port, () => {
  console.log(`BuyLead Assistant API on http://localhost:${config.port}`);
});
