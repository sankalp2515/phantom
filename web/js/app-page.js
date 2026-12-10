import "./site.js";
import { mountApp } from "./app.js";
mountApp(document.querySelector("[data-app]"), { autostart: true });
