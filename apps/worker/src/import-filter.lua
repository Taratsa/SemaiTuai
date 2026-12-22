-- Imported books are untrusted and must fit the manuscript dialect.
function Image(el)
  if not el.src:match("^asset://") then
    return el.caption
  end
end
function Link(el)
  if not (el.target:match("^https?://") or el.target:match("^mailto:")) then
    return el.content
  end
end
function Figure(el) return el.content end
function Div(el) return el.content end
function Span(el) return el.content end
function RawInline() return {} end
function RawBlock() return {} end
