# GC Song Request

A phone-sized scrolling neon sign. Enter a message, pick a colour and speed, and choose **Show full screen**. Hold your phone sideways for the biggest text. Tap the sign for **Pause** and **Exit**. With a keyboard, use Space to pause and Escape to exit.

The app requests native fullscreen, a landscape lock, and a screen wake lock when supported. It falls back to a landscape-oriented sign inside the available browser viewport. You can add GC Song Request to your phone's home screen to open it without the usual browser toolbar. The current message and settings are saved in browser storage on the device.

## Local development

Serve the static files in `public`. For example:

```sh
python -m http.server 8174 --bind 127.0.0.1 --directory public
```

Open http://127.0.0.1:8174. The Vercel project serves the same static files. The checked-in Vercel configuration selects Sydney for any functions. This app uses no functions or database.
