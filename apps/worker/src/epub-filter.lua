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
function RawInline() return {} end
function RawBlock() return {} end
