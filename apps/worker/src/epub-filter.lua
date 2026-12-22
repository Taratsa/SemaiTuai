-- Manuscript text is untrusted: Pandoc would otherwise read any server file an image points at.
-- Only figures the build copied into assets/ survive, and raw HTML/TeX is dropped.
function Image(el)
  if not el.src:match("^assets/[%x%-]+%.%a+$") then
    return el.caption
  end
end
function RawInline() return {} end
function RawBlock() return {} end
