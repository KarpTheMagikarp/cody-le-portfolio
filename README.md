# cody-Portfolio

My portfolio, pretty much a little retro OS you can click around in. Live at [codyle.vercel.app](https://codyle.vercel.app).

It's plain HTML, CSS and JavaScript with no build step. Apps open in windows you can stack and drag around, clicking the desktop tucks them all under the dock, and the contact form goes through Formspree.

## Running it locally

Serve the `public` folder with anything, for example:

```
cd public
python -m http.server 8000
```

Then open http://localhost:8000. That's it!

Deploys go through Vercel. `npm run dev` works too if you have the Vercel CLI.

## License

CC BY-NC 4.0, see [LICENSE](LICENSE).
