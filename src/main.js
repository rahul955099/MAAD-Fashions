import { createApp } from "vue";
import "./index.css";
import App from "./App.vue";
import router from "./router";
import { api } from "./services/api.js";

// Give a sleeping backend a head start while the page loads.
api.wake();

createApp(App).use(router).mount("#root");
