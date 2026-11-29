# Lumen – iLink ceiling light app

## Run it

Needs Git and Python. In a terminal:

```
git clone https://github.com/Vengeful-Ghost/LightApp.git; cd LightApp; python -m http.server 5173
```

No Python? Use `npx serve -l 5173` instead of the last part (needs Node.js).

Then open **http://localhost:5173** in **Chrome or Edge**. Use the word `localhost`, not an IP address, or Bluetooth is blocked.

## Connect to the light

1. Turn the light on and close the iLink app on your phone. Only one app can connect at a time.
2. In Lumen, open the **Light** tab and tap **Connect to light**.

## iPhone

Safari and Chrome on iPhone can't use Bluetooth. Put the app online at an `https://` address (for example GitHub Pages), then open that address in the free **Bluefy** browser.
