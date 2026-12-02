// Stub of the `docx` module — records a plain model of the document instead of
// building real OOXML. Used by the Phase C PDF pipeline so that the PDF is
// rendered from the SAME generator file as the docx (single source of truth).
class TextRun { constructor(o) { Object.assign(this, o); } }
class Paragraph { constructor(o) { this.o = o || {}; } }
class TableRow { constructor(o) { this.o = o || {}; this.cells = (o && o.children) || []; } }
class TableCell { constructor(o) { this.o = o || {}; } }
class Table { constructor(o) { this.o = o || {}; this.rows = (o && o.rows) || []; } }
class Header { constructor(o) { this.o = o || {}; } }
class Footer { constructor(o) { this.o = o || {}; } }
class Document { constructor(o) { this.o = o || {}; this.styles = o.styles; this.sections = o.sections; } }
const proxyEnum = new Proxy({}, { get: (t, k) => String(k) });
const AlignmentType = proxyEnum;
const HeadingLevel = proxyEnum;
const WidthType = proxyEnum;
const BorderStyle = proxyEnum;
const ShadingType = proxyEnum;
const SectionType = proxyEnum;
const TableLayoutType = proxyEnum;
const NumberFormat = proxyEnum;
const PageNumber = { CURRENT: "{{PAGE}}", TOTAL_PAGES: "{{TOTAL}}" };
const Packer = {
  toBuffer: async (doc) => {
    const fs = require("fs");
    fs.writeFileSync(process.env.MODEL_OUT, JSON.stringify({
      sections: (doc.sections || []).map(s => ({ children: s.children || [] })),
    }));
    return Buffer.alloc(0);
  },
};
module.exports = {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  Header, Footer, PageNumber, AlignmentType, HeadingLevel, WidthType,
  BorderStyle, ShadingType, SectionType, TableLayoutType, NumberFormat,
};
