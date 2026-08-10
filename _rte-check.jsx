import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { RichTextEditor } from './src/components/common/RichTextEditor';
import { renderFormattedText } from './src/utils/richText';

const SEED = `## What you get

Intro line with **bold**, *italic*, __underline__ and ~~strike~~.

- Private WhatsApp group
- Monthly teardown

1. First step
2. Second step

> Best money I ever spent

See [my site](https://example.com) for more.`;

function App() {
  const [v, setV] = useState(SEED);
  return (
    <div>
      <h3>Editor</h3>
      <RichTextEditor value={v} onChange={setV} placeholder="What is this plan for?" minHeight={130} />
      <h3 style={{marginTop:24}}>Public profile rendering</h3>
      <div style={{border:'1px solid #ddd',borderRadius:8,padding:16}}>{renderFormattedText(v)}</div>
      <h3 style={{marginTop:24}}>Stored value</h3>
      <pre id="stored" style={{background:'#f5f5f5',padding:12,whiteSpace:'pre-wrap',fontSize:12}}>{v}</pre>
    </div>
  );
}
createRoot(document.getElementById('root')).render(<App />);
