import { parsePdf } from './parse.mjs';

self.onmessage = async ({ data }) => {
  self.postMessage(await parsePdf(data.bytes, data.size));
};
