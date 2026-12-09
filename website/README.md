# MCU Connection Atlas

Static HTML, CSS, and JavaScript. Dagre automatically places nodes and routes edges. No npm install or bundling is needed.

Serve the `dist` directory over HTTP. The atlas reads the public MCU-Movie-List Mermaid document from GitHub at runtime and falls back to the included snapshot. The poster manifest maps stable graph node IDs to local images, poster source and extracted accent colors. Missing artwork uses a title card; no page requires a live poster provider. To use approved Moctale imagery, add the image and a credited entry in `dist/posters.json`. Artwork remains the property of its respective rights holders.
