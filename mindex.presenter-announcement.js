// Announcement rendering and pagination share the Presenter stage geometry.
function renderPresenterAnnouncementItems(items,slide) {
  return items.map(item=>{
    const marker=String(item.marker||"").trim();
    return `<div class="presenter-announcement-item${marker?"":" presenter-announcement-item--plain"}">
      ${marker?`<span class="presenter-announcement-marker">${escapeHtml(marker)}</span>`:""}
      <span class="presenter-announcement-copy">${item.lines.map((line,index)=>{
        const plain=window.MindexInlineText.plain(line);
        const subitem=window.MindexInlineText.announcementSubitem(plain)||index===0&&item.continuedSubitem;
        return `<span${subitem?' class="presenter-announcement-subitem"':""} style="--line-chars: ${presenterLineCharEstimate(plain)}">${line?escapePresenterSlideLine(line,slide):"<br>"}</span>`;
      }).join("")}</span>
    </div>`;
  }).join("");
}

function presenterAnnouncementRegionFits(box) {
  const bounds=box.getBoundingClientRect();
  const heading=box.matches(".presenter-announcement-items")
    ? box.parentElement.querySelector(".presenter-liturgical-body-heading")?.getBoundingClientRect()
    : null;
  const top=heading?Math.max(bounds.top,heading.bottom):bounds.top;
  const tolerance=presenterTextFitScale(box);
  return presenterTextFits(box) && [...box.children].every(item=>{
    const rect=item.getBoundingClientRect();
    return rect.top>=top-tolerance&&rect.bottom<=bounds.bottom+tolerance;
  });
}

function paginatePresenterAnnouncements(items,slide,service) {
  // Use the same fixed stage and base typography as the presenter previews.
  const stage=document.createElement("div");
  const chromakey=slide.type==="lyrics";
  stage.className=`presenter-output-root${chromakey?"":" no-chromakey"}`;
  stage.style.cssText="position:fixed;left:-2000px;top:0;width:1920px;height:1080px;visibility:hidden;pointer-events:none";
  stage.setAttribute("aria-hidden","true");
  stage.innerHTML=renderPresenterSlideFrame(slide,{noChromakey:!chromakey,serviceId:service?.id,serviceDate:service?.date});
  document.body.append(stage);
  try {
    const box=stage.querySelector(chromakey?".presenter-slide-text":".presenter-announcement-region--news");
    if(!box?.clientWidth||!box.clientHeight)return [items];
    return window.MindexInlineText.announcementPages(items,page=>{
      if(chromakey){
        box.innerHTML=renderPresenterSlideText({...slide,text:serializePresenterAnnouncementItems(page)});
        return box.children.length<=2&&presenterLyricBoxFits(box);
      }
      box.innerHTML=renderPresenterAnnouncementItems(page,slide);
      return presenterAnnouncementRegionFits(box);
    });
  } finally {
    stage.remove();
  }
}

function fitPresenterAnnouncementRegions(host) {
  host.querySelectorAll(".presenter-announcement-region, .presenter-liturgical-body > .presenter-announcement-items").forEach(box=>{
    box.style.removeProperty("font-size");
    const base=parseFloat(getComputedStyle(box).fontSize);
    if(!box.clientWidth||!box.clientHeight||!Number.isFinite(base))return;
    const fits=()=>presenterAnnouncementRegionFits(box);
    if(box.matches(".presenter-announcement-region--news")){
      presenterTextFitStatus(box,!fits());
      return;
    }
    fitPresenterTextBox(box,{fits});
  });
}
