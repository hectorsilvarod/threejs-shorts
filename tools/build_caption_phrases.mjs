#!/usr/bin/env node
// Convert aligned word captions from stdin into v2.1 phrase captions.
import fs from "fs";
import { buildCaptionPhrases } from "../src/captions.js";

const input = JSON.parse(fs.readFileSync(0, "utf8"));
const captions = Array.isArray(input) ? input : input.captions;
process.stdout.write(JSON.stringify(buildCaptionPhrases(captions)));
