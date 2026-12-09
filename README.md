# MCU-Movie-List
A movie list showing the connections of MCU movies

## MCU Connection Atlas

The full static website is in [`website/`](website/). It includes the HTML, CSS, JavaScript, routing code, credits, poster assets, and a bundled copy of [`list.md`](list.md). No npm install or build step is needed.

Serve the site locally from the repository root:

```sh
python3 -m http.server 8000 --directory website/dist
```

Then open http://localhost:8000/. To run the graph and layout checks, run `cd website && node check.cjs`. The Atlas reads the latest root movie list from GitHub when it can; the bundled copy is the fallback.
