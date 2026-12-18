# AIMERS on-device lesson search

The browser runs the quantized ONNX build of `sentence-transformers/all-MiniLM-L6-v2` from `Xenova/all-MiniLM-L6-v2` at revision `751bff37182d3f1213fa05d7196b954e230abad9`. The model and ONNX build use the Apache 2.0 license. The weights have SHA-256 `afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1`.

- [Original model and license](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2)
- [Pinned ONNX conversion](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9)

The model runs in a browser worker using Transformers.js 3.8.1 and WebAssembly. It ranks existing passages from AIMERS guide notes and published lessons. It sends no prompts to an inference service, generates no answers, and stores no student question history on the server. Model files are public, served from the AIMERS site, and loaded only when the student searches.
