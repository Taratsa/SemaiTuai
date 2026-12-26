-- Manuscript text is untrusted: Pandoc would otherwise read any server file an image points at.
-- Only figures the build copied into assets/ survive, and raw HTML/TeX is dropped.
function Image(el)
  if not el.src:match("^assets/[%x%-]+%.%a+$") then
    return el.caption
  end
end
-- A heading without text becomes a nav link without text, which EPUBCheck rejects (RSC-005).
function Header(el)
  if not pandoc.utils.stringify(el):gsub("\194\160", ""):match("%S") then
    return #el.content > 0 and pandoc.Para(el.content) or {}
  end
end
-- Source-page comments are the only raw input that survives: they become accessible page breaks.
local function pagebreakMarker(text)
  local page = text:match("^%s*<!%-%-%s*source%-page:%s*(%d+)%s*%-%->%s*$")
  if not page then return nil end
  return string.format(
    '<span id="page-%s" epub:type="pagebreak" role="doc-pagebreak" aria-label="%s"></span>',
    page,
    page
  )
end
function RawInline(el)
  local marker = pagebreakMarker(el.text)
  if marker then return pandoc.RawInline("html", marker) end
  return {}
end
function RawBlock(el)
  local marker = pagebreakMarker(el.text)
  if marker then return pandoc.RawBlock("html", marker) end
  return {}
end
