# Chatter Strike

Two free, single-player 3D modes are available in Games: Drone Defense (five waves of robotic drones) and Pulse Range (45-second moving target practice). Tap or click a visible target to fire, recharge with R or the Reload button, and pause through the HUD. Audio is synthesized with Web Audio; models and scenery are original procedural geometry. The 3D engine is the MIT-licensed Three.js r160 build already embedded in Chatter Rush, extracted with its existing license notice intact.

Personal bests are stored locally, with separate keys for each mode. No balances, wagers, prizes, leaderboard API, or user data are touched. Android and web share the static HTML through the existing Capacitor/Vite architecture.

## Test
Run `node scripts/strike-smoke.mjs` from the repository root. It exercises game state, model raycasting, scoring, reload, pause/resume, loss/timeouts and retry with real Three.js math but a stubbed renderer. Before production, manually test both game cards, graphics, touch, sound, resizing, background pause, WebGL fallback, and back navigation on desktop and Android/iOS devices. Verify PWA and Android packaging include both files.
