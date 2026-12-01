# Viewport-Based Text Inspector 1 Improve Image Text Inspector

> Platform: chatgpt · Model: auto · Updated: 2026-12-01T05:49:19.689Z

## ?? User

User A.T.: 20261201-12:53:22

// ==UserScript==
// @name         Image Nearest Text Inspector (agnostic)
// @namespace    local.img.nearest-text
// @version      0.4
// @description  Hover an image to see closest visible text in distance bands
// @match        *://*/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const BANDS = [5, 10, 20, 50, 70];
  const MAX_TEXT = 220;

  let paused = false;
  let scheduled = false;
  let mouseX = 0;
  let mouseY = 0;

  const balloon = document.createElement('div');
  Object.assign(balloon.style, {
    position: 'fixed',
    zIndex: '2147483647',
    display: 'none',
    width: '540px',
    maxHeight: '68vh',
    overflow: 'auto',
    padding: '10px 12px',
    background: '#171717',
    color: '#eee',
    border: '1px solid #888',
    borderRadius: '7px',
    boxShadow: '0 4px 15px #0009',
    font: '12px/1.4 Consolas, monospace',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    pointerEvents: 'auto'
  });
  document.documentElement.appendChild(balloon);

  function clean(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  function isVisible(el) {
    if (!el || el === balloon || balloon.contains(el)) return false;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'none' || +st.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  }

  function gap(a, b) {
    const dx = Math.max(0, Math.max(a.left - b.right, b.left - a.right));
    const dy = Math.max(0, Math.max(a.top - b.bottom, b.top - a.bottom));
    return Math.hypot(dx, dy);
  }

  function collect(img, imgRect) {
    const larger = Math.max(imgRect.width, imgRect.height);
    const maxDist = larger * 0.75;

    // Modest ancestor search root — still general
    let root = img;
    for (let i = 0; i < 6 && root.parentElement; i++) {
      root = root.parentElement;
      if (root.querySelectorAll('img').length > 8) break;
    }

    const out = [];
    const seen = new Set();

    const nodes = root.querySelectorAll('*');
    for (const el of nodes) {
      if (el === img || img.contains(el) || el.contains(img)) continue;
      if (!isVisible(el)) continue;

      const text = clean(el.innerText || el.textContent || '');
      if (text.length < 2 || text.length > MAX_TEXT) continue;
      if (seen.has(text)) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) continue;

      const dist = gap(imgRect, rect);
      if (dist > maxDist) continue;

      seen.add(text);
      out.push({ text, dist, el });
    }

    out.sort((a, b) => a.dist - b.dist);
    return out;
  }

  function report(img) {
    const imgRect = img.getBoundingClientRect();
    if (imgRect.width < 16 || imgRect.height < 16) return 'Image too small';

    const larger = Math.max(imgRect.width, imgRect.height);
    const cands = collect(img, imgRect);

    const lines = [
      `IMG ${imgRect.width.toFixed(0)}×${imgRect.height.toFixed(0)}`,
      (img.alt || img.title || img.src || '').slice(0, 100),
      ''
    ];

    for (const pct of BANDS) {
      const limit = larger * (pct / 100);
      const hit = cands.find(c => c.dist <= limit);
      if (hit) {
        const actual = (hit.dist / larger * 100).toFixed(1);
        lines.push(`── ${pct}% (≤${limit.toFixed(0)}px) ──`);
        lines.push(`${hit.dist.toFixed(0)}px  ~${actual}%`);
        lines.push(hit.text.slice(0, 200));
      } else {
        lines.push(`── ${pct}% ──`);
        lines.push('(none)');
      }
      lines.push('');
    }

    if (cands[0]) {
      const c = cands[0];
      lines.push(`closest overall: ${c.dist.toFixed(0)}px`);
    }

    lines.push('\nCtrl+7 pause/resume');
    return lines.join('\n');
  }

  function update() {
    if (paused) return;
    const el = document.elementFromPoint(mouseX, mouseY);
    const img = el && (el.tagName === 'IMG' ? el : el.closest('img'));
    if (!img) {
      balloon.style.display = 'none';
      return;
    }
    balloon.textContent = report(img);
    balloon.style.display = 'block';
    balloon.style.left = Math.max(4, Math.min(mouseX + 16, innerWidth - 560)) + 'px';
    balloon.style.top  = Math.max(4, Math.min(mouseY + 16, innerHeight - 200)) + 'px';
  }

  document.addEventListener('mousemove', e => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    if (paused || scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      update();
    });
  }, true);

  document.addEventListener('keydown', e => {
    if (!e.ctrlKey || e.altKey || e.shiftKey || e.key !== '7') return;
    e.preventDefault();
    e.stopPropagation();
    paused = !paused;
    balloon.style.border = paused ? '2px solid #22c55e' : '1px solid #888';
    if (paused) balloon.textContent += '\n\n[PAUSED]';
    else update();
  }, true);
})();  ---i want to use it fetch youtube video thumb 's author and title , but fail ? i want it be as site agnostic as possible , is my demand viable  ? how to fix  ?

## ?? Assistant

Assistant A.T.: 20261201-12:54:27

[L1] <!DOCTYPE html>
[L2] <!-- saved from url=(0024)https://www.youtube.com/ -->
[L3] <html style="font-size: 62.5%;font-family: Roboto, Arial, sans-serif;" lang="en" darker-dark-theme="" darker-dark-theme-deprecate="" system-icons="" color-version="v2_0" typography="" typography-spacing=""><head><meta http-equiv="Content-Type" content="text/html; charset=UTF-8"><script data-original-src="/s/player/b485e332/player_es6.vflset/en_US/captions.js" nonce="" src="./YouTube ---- myaccount - 20261201 https___www.youtube.com__files/captions.js.download"></script><script id="js-1124342058" src="https://static.doubleclick.net/instream/ad_status.js" nonce=""></script><script id="js-1065286052" src="./YouTube ---- myaccount - 20261201 https___www.youtube.com__files/cast_sender.js.download" nonce="" data-loaded="true"></script><script data-original-src="/s/player/b485e332/player_es6.vflset/en_US/miniplayer.js" nonce="" src="./YouTube ---- myaccount - 20261201 https___www.youtube.com__files/miniplayer.js.download"></script><script data-original-src="/s/player/b485e332/player_es6.vflset/en_US/remote.js" nonce="" src="./YouTube ---- myaccount - 20261201 https___www.youtube.com__files/remote.js.download"></script><script data-original-src="/s/player/b485e332/player_es6.vflset/en_US/offline.js" nonce="" src="./YouTube ---- myaccount - 20261201 https___www.youtube.com__files/offline.js.download"></script><script data-original-src="/s/player/b485e332/player_es6.vflset/en_US/endscreen.js" nonce="" src="./YouTube ---- myaccount - 20261201 https___www.youtube.com__files/endscreen.js.download"></script><script data-id="_gd" nonce="">window.WIZ_global_data = {"AfY8Hf":false,"FL1an":false,"HiPsbb":0,"MUE6Ne":"youtube_web","MuJWjd":false,"TSDtV":"%.@.[[null,[[45862259,null,false,null,null,null,\"sZycyd\"],[45824912,131072,null,null,null,null,\"b2C2B\"]],\"\"]]]","UUFaWc":"%.@.null,1000,2]","cfb2h":"youtube.web-front-end-critical_20261129.04_p0","gTCm1":true,"hsFLT":"%.@.null,10,3]","nQyAE":{},"oxN3nb":{"1":false,"0":false,"899588437":false,"772657768":true,"513659523":false,"568333945":true,"651175828":false,"722764542":false,"748402145":false,"748402146":false,"748402147":true,"1602613185":true,"861377723":false,"861377724":false,"869336903":false,"882674507":false,"869336904":true,"869336905":true,"386066704":false,"1329341681":false,"283953155":true,"995371348":false,"582785864":true,"408176738":false,"1014124192":false,"262854461":false,"955500419":false,"281223213":false,"683749201":false,"1797454991":false,"1240557993":false,"1587166691":false},"u4g7r":"%.@.null,1,3]","xnI9P":false,"xwAfE":true,"yFnxrf":2486};</script><meta http-equiv="origin-trial" content="ApvK67ociHgr2egd6c2ZjrfPuRs8BHcvSggogIOPQNH7GJ3cVlyJ1NOq/COCdj0+zxskqHt9HgLLETc8qqD+vwsAAABteyJvcmlnaW4iOiJodHRwczovL3lvdXR1YmUuY29tOjQ0MyIsImZlYXR1cmUiOiJQcml2YWN5U2FuZGJveEFkc0FQSXMiLCJleHBpcnkiOjE2OTUxNjc5OTksImlzU3ViZG9tYWluIjp0cnVlfQ=="><meta name="apple-itunes-app" content="app-id=544007664, app-argument=https://www.youtube.com/?referring_app=com.apple.mobilesafari-smartbanner, affiliate-data=ct=smart_app_banner_polymer&amp;pt=9008"><script nonce="">var ytcfg={d:function(){return window.yt&&yt.config_||ytcfg.data_||(ytcfg.data_={})},get:function(k,o){return k in ytcfg.d()?ytcfg.d()[k]:o},set:function(){var a=arguments;if(a.length>1)ytcfg.d()[a[0]]=a[1];else{var k;for(k in a[0])ytcfg.d()[k]=a[0][k]}}};
[L4] window.ytcfg.set('EMERGENCY_BASE_URL', '\/error_204?t\x3djserror\x26level\x3dERROR\x26client.name\x3d1\x26client.version\x3d2.20261130.00.00');</script><script nonce="">(function(){window.yterr=window.yterr||true;window.unhandledErrorMessages={};window.unhandledErrorCount=0;
[L5] window.onerror=function(msg,url,line,columnNumber,error){var err;if(error)err=error;else{err=new Error;err.stack="";err.message=msg;err.fileName=url;err.lineNumber=line;if(!isNaN(columnNumber))err["columnNumber"]=columnNumber}var message=String(err.message);if(!err.message||message in window.unhandledErrorMessages||window.unhandledErrorCount>=5)return;window.unhandledErrorCount+=1;window.unhandledErrorMessages[message]=true;var img=new Image;window.emergencyTimeoutImg=img;img.onload=img.onerror=function(){delete window.emergencyTimeoutImg};
[L6] var combinedLineAndColumn=err.lineNumber;if(!isNaN(err["columnNumber"]))combinedLineAndColumn=combinedLineAndColumn+(":"+err["columnNumber"]);var stack=err.stack||"";var values={"msg":message,"type":err.name,"client.params":"unhandled window error","file":err.fileName,"line":combinedLineAndColumn,"stack":stack.substr(0,500)};var thirdPartyScript=!err.fileName||err.fileName==="<anonymous>"||stack.indexOf("extension://")>=0;var replaced=stack.replace(/https:\/\/www.youtube.com\//g,"");if(replaced.match(/https?:\/\/[^/]+\//))thirdPartyScript=
[L7] true;else if(stack.indexOf("trapProp")>=0&&stack.indexOf("trapChain")>=0)thirdPartyScript=true;else if(message.indexOf("redefine non-configurable")>=0)thirdPartyScript=true;var baseUrl=window["ytcfg"].get("EMERGENCY_BASE_URL","https://www.youtube.com/error_204?t=jserror&level=ERROR");var unsupported=message.indexOf("window.customElements is undefined")>=0;if(thirdPartyScript||unsupported)baseUrl=baseUrl.replace("level=ERROR","level=WARNING");var parts=[baseUrl];var key;for(key in values){var value=
[L8] values[key];if(value)parts.push(key+"="+encodeURIComponent(value))}img.src=parts.join("&")};
[L9] (function(){function _getExtendedNativePrototype(tag){var p=this._nativePrototypes[tag];if(!p){p=Object.create(this.getNativePrototype(tag));var p$=Object.getOwnPropertyNames(window["Polymer"].Base);var i=0;var n=void 0;for(;i<p$.length&&(n=p$[i]);i++)if(!window["Polymer"].BaseDescriptors[n])try{p[n]=window["Polymer"].Base[n]}catch(e){throw new Error("Error while copying property: "+n+". Tag is "+tag);}try{Object.defineProperties(p,window["Polymer"].BaseDescriptors)}catch(e){throw new Error("Polymer define property failed for "+
[L10] Object.keys(p));}this._nativePrototypes[tag]=p}return p}function handlePolymerError(msg){window.onerror(msg,window.location.href,0,0,new Error(Array.prototype.join.call(arguments,",")))}var origPolymer=window["Polymer"];var newPolymer=function(config){if(!origPolymer._ytIntercepted&&window["Polymer"].Base){origPolymer._ytIntercepted=true;window["Polymer"].Base._getExtendedNativePrototype=_getExtendedNativePrototype;window["Polymer"].Base._error=handlePolymerError;window["Polymer"].Base._warn=handlePolymerError}return origPolymer.apply(this,
[L11] arguments)};var origDescriptor=Object.getOwnPropertyDescriptor(window,"Polymer");Object.defineProperty(window,"Polymer",{set:function(p){if(origDescriptor&&origDescriptor.set&&origDescriptor.get){origDescriptor.set(p);origPolymer=origDescriptor.get()}else origPolymer=p;if(typeof origPolymer==="function")Object.defineProperty(window,"Polymer",{value:origPolymer,configurable:true,enumerable:true,writable:true})},get:function(){return typeof origPolymer==="function"?newPolymer:origPolymer},configurable:true,
[L12] enumerable:true})})();}).call(this);
[L13] </script><script nonce="">window.Polymer=window.Polymer||{};window.Polymer.legacyOptimizations=true;window.Polymer.setPassiveTouchGestures=true;window.ShadyDOM={force:true,preferPerformance:true,noPatch:true};
[L14] window.polymerSkipLoadingFontRoboto = true;window.ShadyCSS = {disableRuntime: true};</script><link rel="shortcut icon" href="https://www.youtube.com/s/desktop/b8c5c80a/img/favicon.ico" type="image/x-icon"><link rel="icon" href="https://www.youtube.com/s/desktop/b8c5c80a/img/favicon_32x32.png" sizes="32x32"><link rel="icon" href="https://www.youtube.com/s/desktop/b8c5c80a/img/favicon_48x48.png" sizes="48x48"><link rel="icon" href="https://www.youtube.com/s/desktop/b8c5c80a/img/favicon_96x96.png" sizes="96x96"><link rel="icon" href="https://www.youtube.com/s/desktop/b8c5c80a/img/favicon_144x144.png" sizes="144x144"><title>YouTube ---- myaccount - 20261201 https://www.youtube.com/</title><link rel="canonical" href="https://www.youtube.com/"><link rel="alternate" media="handheld" href="https://m.youtube.com/"><link rel="alternate" media="only screen and (max-width: 640px)" href="https://m.youtube.com/"><meta property="og:image" content="https://www.youtube.com/img/desktop/yt_1200.png"><meta property="og:title" content="YouTube"><meta property="fb:app_id" content="87741124305"><link rel="alternate" href="android-app://com.google.android.youtube/http/www.youtube.com/"><link rel="alternate" href="ios-app://544007664/vnd.youtube/www.youtube.com/"><meta name="description" content="Enjoy the videos and music you love, upload original content, and share it all with friends, family, and the world on YouTube."><meta name="keywords" content="video, sharing, camera phone, video phone, free, upload"><script nonce="">if ('undefined' == typeof Symbol || 'undefined' == typeof Symbol.iterator) {delete Array.prototype.entries;}</script><script nonce="">var ytcsi={gt:function(n){n=(n||"")+"data_";return ytcsi[n]||(ytcsi[n]={tick:{},info:{},gel:{preLoggedGelInfos:[]}})},now:window.performance&&window.performance.timing&&window.performance.now&&window.performance.timing.navigationStart?function(){return window.performance.timing.navigationStart+window.performance.now()}:function(){return(new Date).getTime()},tick:function(l,t,n){var ticks=ytcsi.gt(n).tick;var v=t||ytcsi.now();if(ticks[l]){ticks["_"+l]=ticks["_"+l]||[ticks[l]];ticks["_"+l].push(v)}ticks[l]=
[L15] v},info:function(k,v,n){ytcsi.gt(n).info[k]=v},infoGel:function(p,n){ytcsi.gt(n).gel.preLoggedGelInfos.push(p)},setStart:function(t,n){ytcsi.tick("_start",t,n)}};
[L16] (function(w,d){function isGecko(){if(!w.navigator)return false;try{if(w.navigator.userAgentData&&w.navigator.userAgentData.brands&&w.navigator.userAgentData.brands.length){var brands=w.navigator.userAgentData.brands;var i=0;for(;i<brands.length;i++)if(brands[i]&&brands[i].brand==="Firefox")return true;return false}}catch(e){setTimeout(function(){throw e;})}if(!w.navigator.userAgent)return false;var ua=w.navigator.userAgent;return ua.indexOf("Gecko")>0&&ua.toLowerCase().indexOf("webkit")<0&&ua.indexOf("Edge")<
[L17] 0&&ua.indexOf("Trident")<0&&ua.indexOf("MSIE")<0}ytcsi.setStart(w.performance?w.performance.timing.responseStart:null);var isPrerender=(d.visibilityState||d.webkitVisibilityState)=="prerender";var vName=!d.visibilityState&&d.webkitVisibilityState?"webkitvisibilitychange":"visibilitychange";if(isPrerender){var startTick=function(){ytcsi.setStart();d.removeEventListener(vName,startTick)};d.addEventListener(vName,startTick,false)}if(d.addEventListener)d.addEventListener(vName,function(){ytcsi.tick("vc")},
[L18] false);if(isGecko()){var isHidden=(d.visibilityState||d.webkitVisibilityState)=="hidden";if(isHidden)ytcsi.tick("vc")}var slt=function(el,t){setTimeout(function(){var n=ytcsi.now();el.loadTime=n;if(el.slt)el.slt()},t)};w.__ytRIL=function(el){if(!el.getAttribute("data-thumb"))if(w.requestAnimationFrame)w.requestAnimationFrame(function(){slt(el,0)});else slt(el,16)}})(window,document);
[L19] </script><link rel="preload" href="https://i.ytimg.com/generate_204" as="fetch"><link rel="preconnect" href="https://i.ytimg.com/"><link rel="dns-prefetch" href="https://i.ytimg.com/"><link as="script" rel="preload" href="./YouTube ---- myaccount - 20261201 https___www.youtube.com__files/m=kevlar_base_module,kevlar_main_module,kevlar_base_sync_mod_chunk" nonce=""><script src="./YouTube ---- myaccount - 20261201 https___www.youtube.com__files/webcomponents-sd.js.download" nonce="" class="js-httpswwwyoutubecomsdesktopb8c5c80ajsbinwebcomponentssdvflsetwebcomponentssdjs"></script><script src="./YouTube ---- myaccount - 20261201 https___www.youtube.com__files/intersection-observer.min.js.download" nonce="" class="js-httpswwwyoutubecomsdesktopb8c5c80ajsbinintersectionobserverminvflsetintersectionobserverminjs"></script><script nonce="">if (window.ytcsi) {window.ytcsi.tick('lpcs', null, '');}</script><script nonce="">(function ytBootstrapConfig() {window.ytplayer={};
[L20] ytcfg.set({"CLIENT_CANARY_STATE":"none","DEVICE":"cbr\u003dChrome\u0026cbrver\u003d154.0.0.0\u0026ceng\u003dWebKit\u0026cengver\u003d537.36\u0026cos\u003dWindows\u0026cosver\u003d10.0\u0026cplatform\u003dDESKTOP","DISABLE_YT_IMG_DELAY_LOADING":false,"ELEMENT_POOL_DEFAULT_CAP":75,"EVENT_ID":"XlEOa_jqGpGW9tMPgYLjgQQ","EXPERIMENT_FLAGS":{"PremiumClientSharedConfig__enable_att_context_processor":true,"PremiumClientSharedConfig__enable_att_for_get_download_action_on_web_client":true,"PremiumClientSharedConfig__enable_att_for_get_premium_on_web_client":true,"ab_det_apb_b":true,"ab_det_apm":true,"ab_det_el_h":true,"ab_det_sb_lo":true,"action_companion_center_align_description":true,"align_ask_youtube_input_on_focus":true,"all_web_enable_network_machine":true,"all_web_network_machine_raw_request":true,"allow_skip_networkless":true,"ask_youtube_horizontal_action_buttons_searchbox":true,"ask_youtube_search_button_in_unfocused_searchbox":true,"ask_youtube_search_icon_searchbox_button":true,"ask_youtube_voice_button_outside_searchbox":true,"att_web_record_metrics":true,"attmusi":true,"attmusiw":true,"bg_st_hr":true,"body_size_via_text_encoder":true,"browse_next_continuations_migration_playlist":true,"browse_reload_continuations_migration_home":true,"c3_enable_button_impression_logging":true,"c3_watch_page_component":true,"cancel_pending_navs":true,"channel_details_shelf_resize_observer":true,"check_user_lact_at_prompt_shown_time_on_web":true,"client_respect_autoplay_switch_button_renderer":true,"client_ui_enable_multi_track_audio_on_web_embedded_player":true,"cold_missing_history":true,"compress_gel":true,"course_hide_playlist_panel_shuffle_and_loop_buttons":true,"cow_optimize_idom_compat":true,"csi_on_gel":true,"dedupping_server_ve":true,"defer_menus":true,"defer_overlays":true,"delay_sheet_open_killswitch":true,"delhi_modern_web_player_compact_video_actions_controls":true,"delhi_modern_web_player_disable_frosted_glass":true,"delhi_modern_web_player_icons":true,"delhi_mweb_colorful_sd":true,"delhi_mweb_colorful_sd_v2":true,"delhi_web_player_use_external_playlist_panel":true,"deprecate_legacy_qna":true,"deprecate_pair_servlet_enabled":true,"desktop_add_to_playlist_renderer_dialog_popup":true,"desktop_delay_player_resizing":true,"desktop_enable_dmpanel_click_drag_scroll":true,"desktop_enable_dmpanel_scroll":true,"desktop_enable_dmpanel_wheel_scroll":true,"desktop_enable_entity_suggest":true,"desktop_enable_new_video_metadata":true,"desktop_enable_scrollable_suggestions_panel":true,"desktop_enable_single_suggestion_highlight":true,"desktop_enable_suggestions_panel_padding":true,"desktop_enable_visual_suggest":true,"desktop_keyboard_capture_keydown_killswitch":true,"desktop_mix_use_sampled_color_for_bottom_bar":true,"desktop_mix_use_sampled_color_for_bottom_bar_search":true,"desktop_mix_use_sampled_color_for_bottom_bar_watch_next":true,"desktop_show_ios_smart_banner":true,"desktop_sparkles_light_cta_button":true,"desktop_use_new_history_manager":true,"disable_ask_youtube_button_animation":true,"disable_child_node_auto_formatted_strings":true,"disable_features_for_supex":true,"disable_home_redundant_search_request":true,"disable_legacy_desktop_remote_queue":true,"disable_mention_encoded_channel_handle_in_post":true,"disable_mini_app_container_web_view_insets":true,"disable_pacf_logging_for_memory_limited_tv":true,"disable_super_chat_buy_button":true,"download_invalid_policy_error_handling":true,"embeds_desktop_enable_volume_slider":true,"embeds_enable_emc3ds_pfl":true,"embeds_web_enable_fullscreen_conversion_ve_logging":true,"enable_active_view_display_ad_renderer_web_home":true,"enable_ads_web_ep_buenos_aires_and_padding_fix":true,"enable_ai_disclosure_for_compact_landscape_image_web":true,"enable_ai_disclosure_for_compact_landscape_image_web_innertube":true,"enable_ai_disclosure_for_compact_landscape_no_button_web":true,"enable_ai_disclosure_for_compact_landscape_no_button_web_innertube":true,"enable_ai_disclosure_for_text_image_no_button_web":true,"enable_ai_disclosure_for_text_image_no_button_web_innertube":true,"enable_ai_disclosure_for_top_landscape_image_web":true,"enable_ai_disclosure_for_top_landscape_image_web_innertube":true,"enable_ai_disclosure_for_video_display_billboard_buttoned_web":true,"enable_ai_disclosure_for_video_display_billboard_buttoned_web_innertube":true,"enable_ai_disc

## ?? Assistant

Assistant A.T.: 20261201-12:54:31

Yes, your demand is viable, but there's an important distinction:

**You can make the inspector site-agnostic without making it blind to website structure.**

Your current script is trying to solve the problem geometrically: find text elements close to an image. YouTube exposes a different challenge: the thumbnail, video title, and author are usually separate DOM elements belonging to the same video-card component.

I would improve your script in two layers:

1. **Generic mode:** Find nearby visible text using geometry, as you're already doing.
2. **Structural mode:** Inspect the image's parent, siblings, and ancestors to find text belonging to the same content card.

The second layer is particularly important. A title might be 100 pixels from the thumbnail, but its parent container might be the actual element that establishes their relationship.

## 1. What I found in your actual YouTube HTML

Your uploaded page contains the newer YouTube layout, not just the older `ytd-thumbnail` layout.

For ordinary videos, I found this structure:

```text
ytd-rich-item-renderer
  └── yt-lockup-view-model
       └── .ytLockupViewModelHost
            ├── a.ytLockupViewModelContentImage
            │    └── img                    ← thumbnail
            │
            └── .ytLockupViewModelMetadata
                 └── yt-lockup-metadata-view-model
                      ├── h3
                      │    └── a.ytLockupMetadataViewModelTitle
                      │         └── span    ← video title
                      │
                      └── .ytLockupMetadataViewModelMetadata
                           └── yt-content-metadata-view-model
                                └── span    ← author/channel
```

Your saved HTML actually contains examples of both title and channel name in this structure. <FileCite ref_id="turn2file4" />

Shorts use a different structure:

```text
ytd-rich-item-renderer
  └── ytm-shorts-lockup-view-model
       ├── a.reel-item-endpoint
       │    └── img
       │
       └── .shortsLockupViewModelHostOutsideMetadata
            └── h3
                 └── a       ← title
```

<FileCite ref_id="turn2file5" />

This explains why a single distance calculation is not a particularly reliable way to extract the author.

## 2. Problems in your existing algorithm

There are four important issues.

| Existing code | Problem |
|---|---|
| `MAX_TEXT = 220` | Can discard larger text containers |
| `el.innerText` | Ancestors collect entire blocks, producing duplicate or mixed text |
| `el.contains(img)` exclusion | Excludes the useful common parent, which may establish the relationship |
| `maxDist = larger * 0.75` | A nearby author/title can be outside the chosen distance |

One more important point:

```js
if (root.querySelectorAll('img').length > 8) break;
```

This can select a fairly broad container, potentially an entire video grid. It is not necessarily the individual video's card.

---

## 3. My recommended solution: hybrid extraction

I would not abandon your original geometric inspector.

Instead, add a metadata extraction function which has:

- A generic mechanism for associating image and text through shared links.
- A YouTube-specific adapter for title and channel.
- Your original distance-band mechanism as a fallback.

This way, YouTube works much more reliably, while other websites can still be inspected without writing a dedicated adapter.

Add this function to your existing script:

<CodeBlock language="javascript" editable>
function extractMetadata(img) {
  const result = {
    title: '',
    author: '',
    source: '',
    href: ''
  };

  // Find the thumbnail's enclosing link.
  const thumbLink = img.closest('a[href]');
  if (thumbLink) result.href = thumbLink.href;

  // --------------------------------------------------
  // 1. YouTube adapter
  // --------------------------------------------------

  if (/youtube\.com$/.test(location.hostname) ||
      /youtube\.com$/.test(location.hostname.replace(/^www\./, ''))) {

    const card = img.closest(
      'ytd-rich-item-renderer,' +
      'ytd-video-renderer,' +
      'ytd-compact-video-renderer,' +
      'ytd-grid-video-renderer'
    );

    if (card) {
      // Modern YouTube video title
      const titleEl = card.querySelector(
        '.ytLockupMetadataViewModelTitle,' +
        '.shortsLockupViewModelHostMetadataTitle a,' +
        '#video-title'
      );

      if (titleEl) {
        result.title = clean(
          titleEl.getAttribute('title') ||
          titleEl.innerText ||
          titleEl.textContent
        );
      }

      // Modern YouTube channel name
      const authorEl = card.querySelector(
        '.ytContentMetadataViewModelMetadataRow a,' +
        '#channel-name a,' +
        'ytd-channel-name a'
      );

      if (authorEl) {
        result.author = clean(
          authorEl.innerText || authorEl.textContent
        );
      }

      result.source = 'YouTube adapter';
    }
  }

  // --------------------------------------------------
  // 2. Generic fallback: shared link relationship
  // --------------------------------------------------

  if (!result.title && thumbLink) {

    let root = thumbLink.parentElement;

    for (let i = 0; i < 8 && root; i++) {

      const links = [...root.querySelectorAll('a[href]')];

      const sameLink = links.find(a =>
        a !== thumbLink &&
        a.href === thumbLink.href &&
        clean(a.innerText || a.textContent)
      );

      if (sameLink) {
        result.title = clean(
          sameLink.getAttribute('title') ||
          sameLink.innerText ||
          sameLink.textContent
        );

        result.source = 'Shared-link heuristic';
        break;
      }

      root = root.parentElement;
    }
  }

  return result;
}
</CodeBlock>

One detail: this adapter deliberately doesn't invent an author when the markup doesn't expose one. In particular, your saved Shorts markup exposes a title but not a channel name in the inspected metadata section.

## 4. Display the extracted metadata

Inside your existing `report(img)` function, immediately after:

```js
const cands = collect(img, imgRect);
```

add:

```js
const meta = extractMetadata(img);
```

Then add these lines to your `lines` array:

```js
'',
'========== METADATA ==========',
`Title : ${meta.title || '(not found)'}`,
`Author: ${meta.author || '(not found)'}`,
`Source: ${meta.source || 'Geometric fallback'}`,
`Link  : ${meta.href || '(none)'}`,
'==============================',
''
```

Now hovering a YouTube thumbnail should give you something like:

```text
========== METADATA ==========

Title : 當月薪9萬清潔工變砲灰? ...
Author: TVBS選新聞
Source: YouTube adapter
Link  : https://www.youtube.com/watch?v=...
==============================
```

The values above illustrate the structure found in your uploaded HTML.

---

## 5. One architectural suggestion

I would eventually organize your inspector into three independent engines:

<box border radius="lg" padding={3} gap={3}>
  <box background="rgba(59,130,246,0.10)" radius="md" padding={3} align="center">
    **Image detector**

    <text color="secondary" size="xs">Find IMG, background-image, picture, SVG</text>
  </box>
  <box align="center">
    <icon name="arrow-down" color="secondary" size="lg"/>
  </box>
  <grid columns={2} gap={2}>
    <grid-item>
      <box border radius="md" padding={2} gap={1}>
        **Structural engine**
        <text size="xs" color="secondary">Parent, siblings, shared links, ancestors</text>
      </box>
    </grid-item>
    <grid-item>
      <box border radius="md" padding={2} gap={1}>
        **Geometric engine**
        <text size="xs" color="secondary">Distance, visibility, nearest text</text>
      </box>
    </grid-item>
  </grid>
  <box align="center">
    <icon name="arrow-down" color="secondary" size="lg"/>
  </box>
  <box background="rgba(34,197,94,0.10)" radius="md" padding={3} align="center">
    **Unified inspector balloon**

    <text color="secondary" size="xs">Title · Author · DOM path · Distance · TextContent</text>
  </box>
</box>

There is one limitation worth remembering: no universal DOM algorithm can reliably identify an author on every website. Some sites don't expose author metadata at all, some use shadow DOM, and some render thumbnails as CSS backgrounds rather than IMG elements.

But you can make a very capable site-agnostic inspector by combining structural relationships and geometry, with small site-specific adapters only when necessary.

**My next recommendation:** improve the structural engine first, particularly the ability to discover the smallest common ancestor of an image and its corresponding text. That is likely to benefit many websites beyond YouTube.

## ?? User

User A.T.: 20261201-12:54:44

try fix  ? possible to let it also support other site  ?

## ?? Assistant

Assistant A.T.: 20261201-12:55:56

Yes. I would fix the original script rather than make it YouTube-dependent.

The new version should work on YouTube and other sites using a general-purpose discovery strategy:

1. Identify the image under your mouse.
2. Find its enclosing link, if any.
3. Walk upward through its ancestors, looking for a content card.
4. Inspect the card's other links, headings, labels and text.
5. Identify likely title and author using structural clues and distance.
6. Keep your original distance-band inspector as a fallback.

**Important improvement:** instead of choosing the nearest text element blindly, the script will look for text that belongs to the same content card.

## Complete replacement — version 0.5

This version retains your original features:

- Hover detection
- Ctrl+7 pause/resume
- Floating balloon
- Five distance bands
- Closest text detection

And adds:

- Generic title detection
- Generic author/channel detection
- Shared-link matching
- Ancestor/card discovery
- YouTube modern layout support
- Shorts support
- Detection method and confidence diagnostics

<CodeBlock language="javascript" editable>
// ==UserScript==
// @name         Image Nearest Text Inspector (Universal)
// @namespace    local.img.nearest-text
// @version      0.5
// @description  Inspect image, title, author and nearby text across websites
// @match        *://*/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const BANDS = [5, 10, 20, 50, 70];
  const MAX_TEXT = 220;
  const MAX_ANCESTORS = 10;

  let paused = false;
  let scheduled = false;
  let mouseX = 0;
  let mouseY = 0;

  // --------------------------------------------------
  // BALLOON
  // --------------------------------------------------

  const balloon = document.createElement('div');

  Object.assign(balloon.style, {
    position: 'fixed',
    zIndex: '2147483647',
    display: 'none',
    width: '560px',
    maxHeight: '75vh',
    overflow: 'auto',
    padding: '10px 12px',
    background: '#171717',
    color: '#eee',
    border: '1px solid #888',
    borderRadius: '7px',
    boxShadow: '0 4px 15px #0009',
    font: '12px/1.5 Consolas, monospace',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    pointerEvents: 'auto'
  });

  document.documentElement.appendChild(balloon);

  // --------------------------------------------------
  // UTILITIES
  // --------------------------------------------------

  function clean(s) {
    return String(s || '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function textOf(el) {
    if (!el) return '';

    return clean(
      el.innerText ||
      el.getAttribute('aria-label') ||
      el.getAttribute('title') ||
      el.textContent
    );
  }

  function isVisible(el) {
    if (!el || el === balloon || balloon.contains(el))
      return false;

    const st = getComputedStyle(el);

    if (
      st.display === 'none' ||
      st.visibility === 'hidden' ||
      +st.opacity === 0
    ) return false;

    const r = el.getBoundingClientRect();

    return r.width > 2 && r.height > 2;
  }

  function rectGap(a, b) {
    const dx = Math.max(
      0,
      a.left - b.right,
      b.left - a.right
    );

    const dy = Math.max(
      0,
      a.top - b.bottom,
      b.top - a.bottom
    );

    return Math.hypot(dx, dy);
  }

  function shortText(s, max = MAX_TEXT) {
    return s.length > max
      ? s.slice(0, max) + '...'
      : s;
  }

  // --------------------------------------------------
  // IMAGE LINK
  // --------------------------------------------------

  function getImageLink(img) {
    return img.closest('a[href]');
  }

  function sameURL(a, b) {
    if (!a || !b) return false;

    try {
      const x = new URL(a, location.href);
      const y = new URL(b, location.href);

      return x.origin === y.origin &&
             x.pathname === y.pathname &&
             x.search === y.search;
    } catch {
      return a === b;
    }
  }

  // --------------------------------------------------
  // FIND THE SMALLEST COMMON CONTENT CARD
  // --------------------------------------------------

  function findCard(img) {
    const thumbLink = getImageLink(img);

    let node = img.parentElement;
    let best = null;
    let bestScore = -Infinity;

    for (let depth = 0;
         node && node !== document.body && depth < MAX_ANCESTORS;
         depth++, node = node.parentElement) {

      if (balloon.contains(node)) continue;

      const links = [...node.querySelectorAll('a[href]')];

      const related = thumbLink
        ? links.filter(a =>
            a !== thumbLink &&
            sameURL(a.href, thumbLink.href) &&
            textOf(a)
          )
        : [];

      const headings = node.querySelectorAll(
        'h1,h2,h3,h4,[role="heading"]'
      );

      const textLength = (node.innerText || '').length;

      let score = 0;

      // A separate link to the same destination
      // is a strong indication of a title.
      if (related.length) score += 100;

      if (headings.length) score += 15;

      // Prefer smaller, more focused containers.
      score -= depth * 3;

      // Avoid entire page sections.
      if (textLength > 1500) score -= 50;
      if (textLength > 5000) score -= 100;

      if (score > bestScore) {
        bestScore = score;
        best = node;
      }

      // Once we find a strong matching card,
      // do not keep expanding unnecessarily.
      if (related.length && depth >= 1) break;
    }

    return best;
  }

  // --------------------------------------------------
  // FIND TITLE
  // --------------------------------------------------

  function findTitle(card, img) {
    if (!card) return null;

    const thumbLink = getImageLink(img);

    // 1. Same destination link as thumbnail.
    if (thumbLink) {
      const links = [...card.querySelectorAll('a[href]')];

      const match = links.find(a =>
        a !== thumbLink &&
        sameURL(a.href, thumbLink.href) &&
        textOf(a).length > 2
      );

      if (match) {
        return {
          text: textOf(match),
          method: 'same destination link',
          element: match
        };
      }
    }

    // 2. Semantic heading.
    const headings = [
      ...card.querySelectorAll(
        'h1,h2,h3,h4,[role="heading"]'
      )
    ].filter(isVisible);

    if (headings.length) {
      headings.sort((a, b) =>
        rectGap(
          img.getBoundingClientRect(),
          a.getBoundingClientRect()
        ) -
        rectGap(
          img.getBoundingClientRect(),
          b.getBoundingClientRect()
        )
      );

      const h = headings[0];

      if (textOf(h)) {
        return {
          text: textOf(h),
          method: 'heading',
          element: h
        };
      }
    }

    // 3. Image's enclosing link title / aria-label.
    const link = getImageLink(img);

    if (link) {
      const value =
        link.getAttribute('aria-label') ||
        link.getAttribute('title');

      if (value) {
        return {
          text: clean(value),
          method: 'image-link attribute',
          element: link
        };
      }
    }

    return null;
  }

  // --------------------------------------------------
  // FIND AUTHOR / CHANNEL / CREATOR
  // --------------------------------------------------

  function findAuthor(card, img, title) {
    if (!card) return null;

    const candidates = [];
    const titleEl = title && title.element;

    const nodes = card.querySelectorAll(
      'a[href],span,p,[class],[aria-label]'
    );

    for (const el of nodes) {
      if (!isVisible(el)) continue;
      if (el === titleEl) continue;

      const txt = textOf(el);

      if (txt.length < 2 || txt.length > 90) continue;

      // Avoid nested duplicates.
      if ([...el.children].some(child =>
        textOf(child) === txt
      )) continue;

      if (title && txt === title.text) continue;

      const cls = (
        typeof el.className === 'string'
          ? el.className
          : ''
      ).toLowerCase();

      const attrs = [
        cls,
        el.id || '',
        el.getAttribute('aria-label') || '',
        el.getAttribute('title') || ''
      ].join(' ').toLowerCase();

      let score = 0;

      // Semantic clues, used across websites.
      if (/author|channel|creator|uploader|byline|owner|publisher/.test(attrs))
        score += 60;

      if (el.matches('a[href]')) score += 12;

      if (el.closest('h1,h2,h3,h4,[role="heading"]'))
        score -= 50;

      // Common irrelevant metadata.
      if (/views?|ago|minutes?|hours?|seconds?|days?|weeks?|months?|years?|subscribers?|likes?/.test(txt))
        score -= 40;

      if (/verified|subscribe|more actions/.test(txt.toLowerCase()))
        score -= 30;

      const r = el.getBoundingClientRect();
      const ir = img.getBoundingClientRect();

      // Prefer elements near the image.
      score -= rectGap(ir, r) * 0.08;

      // Prefer a separate link rather than
      // an arbitrary text fragment.
      if (el.matches('a[href]')) {
        score += 5;
      }

      // Short names are generally more plausible
      // than long metadata paragraphs.
      if (txt.length <= 40) score += 5;

      candidates.push({
        text: txt,
        score,
        element: el,
        hint: attrs.slice(0, 100)
      });
    }

    candidates.sort((a, b) => b.score - a.score);

    if (!candidates.length) return null;

    return {
      text: candidates[0].text,
      score: candidates[0].score,
      method: 'generic semantic heuristic',
      candidates: candidates.slice(0, 4)
    };
  }

  // --------------------------------------------------
  // UNIVERSAL METADATA EXTRACTION
  // --------------------------------------------------

  function extractMetadata(img) {
    const card = findCard(img);

    const title = findTitle(card, img);

    const author = findAuthor(card, img, title);

    const link = getImageLink(img);

    return {
      card,
      title,
      author,
      href: link ? link.href : '',
      cardTag: card
        ? card.tagName.toLowerCase()
        : '(not found)',
      cardClass: card
        ? String(card.className).slice(0, 180)
        : '',
    };
  }

  // --------------------------------------------------
  // ORIGINAL GEOMETRIC TEXT ENGINE
  // --------------------------------------------------

  function collect(img, imgRect) {
    let root = img;

    for (let i = 0; i < 6 && root.parentElement; i++) {
      root = root.parentElement;

      if (
        root.querySelectorAll('img').length > 8
      ) break;
    }

    const out = [];
    const seen = new Set();

    const nodes = root.querySelectorAll(
      'h1,h2,h3,h4,p,a,span,div,li'
    );

    for (const el of nodes) {
      if (el === img || img.contains(el) || el.contains(img))
        continue;

      if (!isVisible(el)) continue;

      // Avoid huge parent text blocks.
      const childrenWithText = [...el.children]
        .filter(child => textOf(child));

      if (childrenWithText.length > 3) continue;

      const text = textOf(el);

      if (
        text.length < 2 ||
        text.length > MAX_TEXT ||
        seen.has(text)
      ) continue;

      const rect = el.getBoundingClientRect();

      if (rect.width < 4 || rect.height < 4)
        continue;

      const dist = rectGap(imgRect, rect);

      const maxDist =
        Math.max(imgRect.width, imgRect.height) * 1.5;

      if (dist > maxDist) continue;

      seen.add(text);

      out.push({
        text,
        dist,
        el
      });
    }

    out.sort((a, b) => a.dist - b.dist);

    return out;
  }

  // --------------------------------------------------
  // REPORT
  // --------------------------------------------------

  function report(img) {
    const imgRect = img.getBoundingClientRect();

    if (imgRect.width < 16 || imgRect.height < 16)
      return 'Image too small';

    const larger = Math.max(
      imgRect.width,
      imgRect.height
    );

    const meta = extractMetadata(img);
    const cands = collect(img, imgRect);

    const lines = [
      '========== IMAGE ==========',
      `Size: ${imgRect.width.toFixed(0)} × ${imgRect.height.toFixed(0)}`,
      `Alt : ${shortText(img.alt || '(empty)', 120)}`,
      `Src : ${shortText(img.currentSrc || img.src, 180)}`,
      '',
      '========== METADATA ==========',
      `Title : ${meta.title?.text || '(not found)'}`,
      `T-Method: ${meta.title?.method || '(none)'}`,
      `Author: ${meta.author?.text || '(not found)'}`,
      `A-Method: ${meta.author?.method || '(none)'}`,
      `A-Score: ${meta.author?.score?.toFixed(1) || '(none)'}`,
      `Link  : ${shortText(meta.href, 180)}`,
      '',
      '========== CARD ==========',
      `Tag  : ${meta.cardTag}`,
      `Class: ${meta.cardClass || '(none)'}`,
      '',
      '========== AUTHOR CANDIDATES =========='
    ];

    if (meta.author?.candidates) {
      for (const c of meta.author.candidates) {
        lines.push(
          `${c.score.toFixed(1)} | ${c.text}`
        );
      }
    } else {
      lines.push('(none)');
    }

    lines.push('');
    lines.push('========== DISTANCE BANDS ==========');

    for (const pct of BANDS) {
      const limit = larger * pct / 100;

      const hit = cands.find(
        c => c.dist <= limit
      );

      if (hit) {
        lines.push(
          `-- ${pct}% (<=${limit.toFixed(0)}px) --`
        );

        lines.push(
          `${hit.dist.toFixed(0)}px`
        );

        lines.push(hit.text.slice(0, 200));
      } else {
        lines.push(`-- ${pct}% --`);
        lines.push('(none)');
      }

      lines.push('');
    }

    if (cands[0]) {
      lines.push(
        `Closest overall: ${cands[0].dist.toFixed(0)}px`
      );
    }

    lines.push('');
    lines.push('Ctrl+7 pause/resume');

    return lines.join('\n');
  }

  // --------------------------------------------------
  // MOUSE
  // --------------------------------------------------

  function update() {
    if (paused) return;

    const el = document.elementFromPoint(
      mouseX,
      mouseY
    );

    const img = el &&
      (el.tagName === 'IMG'
        ? el
        : el.closest('img'));

    if (!img) {
      balloon.style.display = 'none';
      return;
    }

    balloon.textContent = report(img);
    balloon.style.display = 'block';

    balloon.style.left =
      Math.max(
        4,
        Math.min(mouseX + 16, innerWidth - 580)
      ) + 'px';

    balloon.style.top =
      Math.max(
        4,
        Math.min(mouseY + 16, innerHeight - 200)
      ) + 'px';
  }

  document.addEventListener('mousemove', e => {
    mouseX = e.clientX;
    mouseY = e.clientY;

    if (paused || scheduled) return;

    scheduled = true;

    requestAnimationFrame(() => {
      scheduled = false;
      update();
    });
  }, true);

  // --------------------------------------------------
  // CTRL + 7
  // --------------------------------------------------

  document.addEventListener('keydown', e => {
    if (
      !e.ctrlKey ||
      e.altKey ||
      e.shiftKey ||
      e.key !== '7'
    ) return;

    e.preventDefault();
    e.stopPropagation();

    paused = !paused;

    balloon.style.border = paused
      ? '2px solid #22c55e'
      : '1px solid #888';

    if (paused) {
      balloon.textContent += '\n\n[PAUSED]';
    } else {
      update();
    }
  }, true);

})();
</CodeBlock>

## 6. How to test it

I suggest testing in this order:

| Website | What to inspect |
|---|---|
| YouTube homepage | Video title + channel |
| YouTube Shorts | Shorts title |
| YouTube search results | Title + channel |
| Reddit | Post title + author |
| News websites | Article title + author |
| Pinterest | Pin title + creator |
| E-commerce sites | Product title + seller |

**One honest limitation:** this is a heuristic-based universal inspector, not a guarantee that every site exposes its author. The author score is a ranking, not a certainty. Also, CSS background images and images inside closed shadow roots aren't covered yet.

## 7. What I particularly want you to examine

Look at these three diagnostic fields in the balloon:

```text
T-Method
A-Method
A-Score
```

They tell us *why* the script selected a particular title and author.

If it picks the wrong author, we can inspect the candidate list rather than blindly changing distance thresholds.

My preferred next improvement would be a **DOM relationship debugger**: show the image's parent, grandparent, great-grandparent, their `textContent`, and their descendant links. That would make it much easier to develop a genuinely site-agnostic extraction engine.

## ?? User

User A.T.: 20261201-13:03:16

can u widen the condition of image to :as long as it is an some size range view port , display the near text  ? , also draw a bounding box to indicate the viewport   ?   say : curr impl CAN fetch the correct string from this 'saved' page ,because the 'saved' page , for each video ,there are 2 things: 1 static image , and 1 motion object (i dont know what it is ) and when mouse pointer is on the static image , it success.  but for the webpage , it cannot.  what 's your idea  ?

## ?? Assistant

Assistant A.T.: 20261201-13:04:19

[L1] <!DOCTYPE html>
[L2] <html lang="en" class="htmlhome">
[L3] <head>
[L4] <title>HD Porn Videos - Full High Definition Movies | EPORNER</title>
[L5] <meta name="robots" content="index, follow" />
[L6] <meta name="description" content="Watch Full HD Porn Videos for free. We have over 5,372,386 full length Hardcore HD Sex Movies in 720p, 1080p and 4K that you can watch online or download. " />
[L7] <link rel="stylesheet" href="/static/style-202611251-sg.css" />
[L8] <link rel="icon" type="image/png" href="https://static-sg-cdn.eporner.com/favicon.png"/>
[L9] <meta name="rating" content="RTA-5042-1996-1400-1577-RTA" />
[L10] <meta name="viewport" content="width=device-width, initial-scale=1">
[L11] <script data-device-version>/**
[L12] * Which version of the site this page shows, phone or computer: css/style/README.md, "Phone and computer versions".
[L13] * Inlined in every page head, comments included, so keep this file short.
[L14] * FOOTGUN: on a phone held on its side the styles in force are not the stylesheets' text: this file rewrites the
[L15] * media rules the page has loaded so they answer as in a window 850 px wide.
[L16] * EPisMobile is assigned to window, never declared: the chunk wraps its files in blocks, and a function declared
[L17] * inside one replaces the page's function for every file of that block.
*/
[L19] (function () {
[L20] if (typeof window.EPisMobile === 'function') return;
[L21] var PHONE_VERSION_MAX_WIDTH = 850;
[L22] var PHONE_SCREEN_SHORT_SIDE_BELOW = 600;
[L23] var STYLESHEET_PHONE_QUERY = '(max-width:' + PHONE_VERSION_MAX_WIDTH + 'px)';
[L24] var WIDTH_CONDITION = /^\(\s*(?:(max|min)-width\s*:\s*([\d.]+)px|width\s*(<=?|>=?)\s*([\d.]+)px)\s*\)$/;
[L25] var MEDIA_RULE = 4;
[L26] var root = document.documentElement;
[L27] var declaresMobile = navigator.userAgentData ? navigator.userAgentData.mobile : /Mobi/.test(navigator.userAgent);
[L28] var rewritten = [], readSheets = [];
[L29] function isPhoneDevice() { return declaresMobile && Math.min(screen.width, screen.height) < PHONE_SCREEN_SHORT_SIDE_BELOW; }
[L30] function isPhoneVersion() { return isPhoneDevice() || window.innerWidth <= PHONE_VERSION_MAX_WIDTH; }
[L31] window.EPisMobile = isPhoneVersion;
[L32] /** One query of a media list, as a window PHONE_VERSION_MAX_WIDTH px wide answers its width conditions. */
[L33] function asInAPhoneWindow(query) {
[L34] if (/^\s*not\b/.test(query)) return query;
[L35] var conditions = query.replace(/^\s+|\s+$/g, '').split(/\s+and\s+/), kept = [];
[L36] for (var i = 0; i < conditions.length; i++) {
[L37] var width = WIDTH_CONDITION.exec(conditions[i]);
[L38] if (!width) { kept.push(conditions[i]); continue; }
[L39] var bound = parseFloat(width[2] || width[4]), sign = width[1] === 'max' ? '<=' : width[1] === 'min' ? '>=' : width[3];
[L40] var met = sign === '<=' ? PHONE_VERSION_MAX_WIDTH <= bound : sign === '<' ? PHONE_VERSION_MAX_WIDTH < bound
[L41] : sign === '>=' ? PHONE_VERSION_MAX_WIDTH >= bound : PHONE_VERSION_MAX_WIDTH > bound;
[L42] var upperBound = sign.charAt(0) === '<';
[L43] if (!met && !upperBound) return 'not all';
[L44] // an upper bound the phone window meets is dropped; one it misses, and a lower bound it meets, stay as written
[L45] if (!met || !upperBound) kept.push(conditions[i]);
}
[L47] return kept.length ? kept.join(' and ') : 'all';
}
[L49] function rewriteMediaRules(rules) {
[L50] for (var i = 0; i < rules.length; i++) {
[L51] if (rules[i].type === MEDIA_RULE) {
[L52] var media = rules[i].media, own = media.mediaText, queries = own.split(',');
[L53] for (var q = 0; q < queries.length; q++) queries[q] = asInAPhoneWindow(queries[q]);
[L54] if (queries.join(', ') !== own) { rewritten.push([media, own]); media.mediaText = queries.join(', '); }
}
[L56] if (rules[i].cssRules) rewriteMediaRules(rules[i].cssRules);
}
}
[L59] function styleAsAPhoneWindow(wanted) {
[L60] if (!wanted) {
[L61] for (var i = 0; i < rewritten.length; i++) rewritten[i][0].mediaText = rewritten[i][1];
[L62] rewritten = []; readSheets = [];
[L63] return;
}
[L65] for (var s = 0; s < document.styleSheets.length; s++) {
[L66] var sheet = document.styleSheets[s];
[L67] if (readSheets.indexOf(sheet) >= 0) continue;
[L68] try { rewriteMediaRules(sheet.cssRules); readSheets.push(sheet); } catch (anotherHostsSheet) {}
}
}
[L71] function showVersion() {
[L72] styleAsAPhoneWindow(isPhoneDevice() && !window.matchMedia(STYLESHEET_PHONE_QUERY).matches);
[L73] root.classList.toggle('ep-mobile', isPhoneVersion());
}
[L75] showVersion();
[L76] window.addEventListener('resize', showVersion);
[L77] // stylesheets that arrive after this script: the rest of the head, the body's, and those added later
[L78] document.addEventListener('DOMContentLoaded', showVersion);
[L79] document.addEventListener('load', function (event) { if (event.target && event.target.sheet) showVersion(); }, true);
})();
[L81] </script>
[L82] <link rel="alternate" hreflang="pl" href="https://pl.eporner.com/" /><link rel="alternate" hreflang="en" href="https://www.eporner.com/" /><link rel="alternate" hreflang="fr" href="https://fr.eporner.com/" /><link rel="alternate" hreflang="es" href="https://es.eporner.com/" /><link rel="alternate" hreflang="pt" href="https://pt.eporner.com/" /><link rel="alternate" hreflang="it" href="https://it.eporner.com/" /><link rel="alternate" hreflang="de" href="https://de.eporner.com/" /><link rel="alternate" hreflang="nl" href="https://nl.eporner.com/" /><link rel="alternate" hreflang="tl-PH" href="https://ph.eporner.com/" /><link rel="alternate" hreflang="ja" href="https://jp.eporner.com/" /><link rel="alternate" hreflang="x-default" href="https://www.eporner.com/" /> <link rel="next" href="https://www.eporner.com/2/"><link rel="canonical" href="https://www.eporner.com/">
[L83] <meta name='yandex-verification' content='45fce94aa5fa44c6' />
[L84] <meta name="twitter:card" content="summary" />
[L85] <meta name="twitter:title" content="HD Porn Videos - Full High Definition Movies | EPORNER" />
[L86] <meta name="twitter:description" content="Watch Full HD Porn Videos for free. We have over 5,372,386 full length Hardcore HD Sex Movies in 720p, 1080p and 4K that you can watch online or download. " />
[L87] <meta name="twitter:image" content="https://static-sg-cdn.eporner.com/oglogo.png" />
[L88] <meta property="og:type" content="article" />
[L89] <meta property="og:url" content="https://www.eporner.com/" />
[L90] <meta property="og:title" content="HD Porn Videos - Full High Definition Movies | EPORNER" />
[L91] <meta property="og:description" content="Watch Full HD Porn Videos for free. We have over 5,372,386 full length Hardcore HD Sex Movies in 720p, 1080p and 4K that you can watch online or download. " />
[L92] <meta property="og:site_name" content="EPORNER.COM" />
[L93] <meta property="og:image" content="https://static-sg-cdn.eporner.com/oglogo.png" />
[L94] <script>
[L95] var EP = EP || {};
[L96] /* ACCOUNT MODAL EARLY ENTRY START */
[L97] EP.account = EP.account || {};
[L98] EP.account.login = EP.account.login || {};
[L99] // The header is clickable before the footer bundle has loaded.
[L100] EP.account.login.openModal = EP.account.login.openModal || function(tab, source) {
[L101] EP.account.login.pendingEntryTab = tab;
[L102] EP.account.login.pendingEntrySource = source === 'header' ? 'header' : null;
[L103] return false;
};
[L105] /* ACCOUNT MODAL EARLY ENTRY END */
[L106] EP.page = EP.page || {};
[L107] EP.ageVerif = EP.ageVerif || {};
[L108] EP.footer = EP.footer || {};
[L109] EP.menu = EP.menu || {};
[L110] EP.beacon = EP.beacon || {};
[L111] EP.menu.items = [];
[L112] EP.user = EP.user || {};
[L113] EP.ads = EP.ads || {};
[L114] EP.user.logged=false;
[L115] EP.user.login=false;
[L116] EP.user.verified=false;
[L117] EP.user.agever=false;
[L118] EP.user.id=false;
[L119] EP.user.hash=false;
[L120] EP.user.csrfToken='15e95e34c82d160b2ec1d2a31fc4bad82958f21578cdc2e3ffb4c4d1c98ed720';
[L121] EP.user.displayColumnsMobile=0;
[L122] EP.user.displayColumnsDesktop=0;
[L123] (function(){
[L124] var u=EP.user||{},h=document.documentElement;
[L125] var c=EPisMobile()?(parseInt(u.displayColumnsMobile,10)||0):(parseInt(u.displayColumnsDesktop,10)||0);
[L126] if(c>0)h.className+=' ep-cols-'+c;
})();
[L128] EP.ageVerif.shouldFireModal = 0;
[L129] EP.ageVerif.strict=false;
[L130] if(document.cookie.indexOf('epcolor=')===-1) {
[L131] EP.page.color='black';
[L132] } else if(document.cookie.indexOf('epcolor=white')!==-1) { EP.page.color='white'; document.documentElement.className += ' epwhite'; }
[L133] else { EP.page.color='black'; }
[L134] EP.prefetch = EP.prefetch || {};
[L135] EP.prefetch.list = EP.prefetch.list || [];
[L136] EP.prefetch.list.push({"url":"/static/style-vjs-20261109.css", "type":"style"});
[L137] EP.prefetch.list.push({"url":"https://static-sg-cdn.eporner.com/vjs/vjs857.js?cache=20261124", "type":"script"});
[L138] EP.beacon.pageType = 'listing';
[L139] var geocc='sg';
[L140] var geoct='JP';
[L141] var georeg='13';
[L142] var EP_tb_loaded=0;
[L143] var EP_translations = {};
[L144] EP_translations["Watch later"]="Watch later";EP_translations["Added"]="Added";EP_translations["My profile"]="My profile";EP_translations["View profile"]="View profile";EP_translations["Upload"]="Upload";EP_translations["Logout"]="Logout";EP_translations["Favorite videos"]="Favorite videos";EP_translations["History"]="History";EP_translations["Library"]="Library";EP_translations["Uploaded videos"]="Uploaded videos";EP_translations["Subscriptions"]="Subscriptions";EP_translations["Playlists"]="Playlists";EP_translations["Settings"]="Settings";EP_translations["Use at least 8 characters."]="Use at least 8 characters.";EP_translations["Account settings"]="Account settings";EP_translations["Content preferences"]="Content preferences";EP_translations["Email verified."]="Email verified.";EP_translations["When your profile is public, this member can see your username in their subscriber list. Subscribe?"]="When your profile is public, this member can see your username in their subscriber list. Subscribe?";EP_translations["Login successful"]="Login successful";EP_translations["Watch video"]="Watch video";EP_translations["Cannot vote for your own comments!"]="Cannot vote for your own comments!";EP_translations["Are you sure you want to delete this comment?"]="Are you sure you want to delete this comment?";EP_translations["Cannot delete comment!"]="Cannot delete comment!";EP_translations["Could not post your comment. Please try again."]="Could not post your comment. Please try again.";EP_translations["Security check could not be completed. Please wait a moment and try again."]="Security check could not be completed. Please wait a moment and try again.";EP_translations["Reply"]="Reply";EP_translations["Cancel"]="Cancel";EP_translations["Another comment is being posted. Please wait."]="Another comment is being posted. Please wait.";EP_translations["Posting comment\u2026"]="Posting comment\u2026";EP_translations["Why are you reporting this comment?"]="Why are you reporting this comment?";EP_translations["Report"]="Report";EP_translations["Could not send your report. Please try again."]="Could not send your report. Please try again.";EP_translations["Please choose a reason."]="Please choose a reason.";EP_translations["Save"]="Save";EP_translations["Could not save your comment. Please try again."]="Could not save your comment. Please try again.";EP_translations["Saving\u2026"]="Saving\u2026";EP_translations["Other"]="Other";EP_translations["Download"]="Download";EP_translations["Spam or advertising"]="Spam or advertising";EP_translations["Harassment or hate"]="Harassment or hate";EP_translations["Involves a minor"]="Involves a minor";EP.ads.pageType = 'home';
[L145] </script>
[L146] <script type="application/ld+json">
{
[L148] "@context": "http://schema.org",
[L149] "@type": "WebSite",
[L150] "url": "https://www.eporner.com/",
[L151] "potentialAction": {
[L152] "@type": "SearchAction",
[L153] "target": "https://www.eporner.com/search?q={search_term_string}",
[L154] "query-input": "required name=search_term_string"
}
}
[L157] </script>
[L158] <meta name="theme-color" content="#AE0000">
[L159] <script>(function(){try{if(EP.page.color==="white"){document.querySelector('meta[name="theme-color"]').setAttribute("content","#666666");}}catch(e){}})();</script>
[L160] </head>
[L161] <body>
[L162] <script>EP.ageVerif.fireFunction = null;</script>
[L163] <header id="header" data-menu-analytics='{"enabled":true,"sampleRate":0.001,"interactionSampleRate":0.01,"samplingRevision":"s2","design":"v2"}' class="ep-search-static">
[L164] <div id="top2"><div class="tcolor"></div>
[L165] <div id="mobimenu">
[L166] <div class="element"><button type="button" id="menuslide" onclick="this.dataset.menuPending=1;return false;" aria-controls="lmenuouter" aria-expanded="false" aria-label="Menu"><svg class="ep-bar-icon ep-bar-icon-menu" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M4 12h16M4 17h16"></path></svg></button></div>
[L167] <div class="element"><button type="button" id="searchslide" onclick="this.dataset.searchPending=1;return false;" aria-label="Search" aria-controls="searcharea" aria-expanded="false"><svg class="ep-bar-icon ep-bar-icon-search" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6.5"></circle><path d="m15.5 15.5 5 5"></path></svg></button></div>
[L168] <div class="element"><a href="/login/" id="loginslide" data-nav-header="login_open" onclick="return EP.account.login.checkSilent(undefined, this);" aria-label="Sign in"><svg class="ep-bar-icon ep-bar-icon-account" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"></circle><path d="M4 21a8 8 0 0 1 16 0"></path></svg></a></div>
[L169] </div>
[L170] <div id="headholder">
[L171] <div id="logo">
[L172] <div itemscope itemtype="http://schema.org/Organization">
[L173] <a data-nav-header="logo" itemprop="url" href="/">
[L174] <svg id="logosvg" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="104" height="34" viewBox="0 0 26.458 7.938" xmlns:v="https://vecta.io/nano"><g><path d="M0 .27v7.4c0 .172.1.27.197.27h2.9c.118 0 .197-.15.197-.27v-.827c0-.16-.118-.27-.197-.27H1V4.65h1.977c.118 0 .197-.15.197-.27v-.827c0-.16-.118-.27-.197-.27H1v-1.92h2.095c.118 0 .197-.15.197-.27V.27c0-.16-.118-.27-.197-.27h-2.9C.07 0 0 .16 0 .27zm3.765 0v7.4c0 .172.1.27.197.27h.607c.118 0 .197-.15.197-.27V4.65h.7a1.47 1.47 0 0 0 1.23-.634c.323-.43.473-1 .473-1.686S7.02 1.073 6.696.644C6.38.215 5.955 0 5.467 0H3.962c-.126 0-.197.16-.197.27zm1 1.096l.7.01c.488 0 .7.226.7.967 0 .7-.205.945-.7.945h-.7zM9.342 0c-.488 0-.914.226-1.22.666-.315.43-.473 1-.48 1.654v3.297c0 .677.15 1.257.465 1.686a1.47 1.47 0 0 0 1.237.634 1.47 1.47 0 0 0 1.23-.634c.323-.43.473-1 .473-1.686V2.32c0-.666-.15-1.246-.473-1.676C10.256.215 9.83 0 9.342 0zm0 1.364c.52 0 .7.28.7.956v3.297c0 .666-.165.956-.7.956s-.7-.28-.7-.956V2.32c0-.666.15-.956.7-.956z"/><use xlink:href="#B"/><path d="M15.4.27v7.4c0 .172.1.27.197.27h.607c.118 0 .197-.15.197-.27V3.394l1.426 4.393c.032.097.1.15.18.15h.607c.118 0 .197-.15.197-.27V.27c0-.16-.118-.27-.197-.27h-.607c-.126 0-.197.16-.197.27v4.286L16.376.16c-.032-.097-.1-.16-.173-.16h-.607c-.126 0-.197.16-.197.27zm3.883 0v7.4c0 .172.1.27.197.27h2.9c.118 0 .197-.15.197-.27v-.827c0-.16-.118-.27-.197-.27h-2.095V4.65h1.977c.118 0 .197-.15.197-.27v-.827c0-.16-.118-.27-.197-.27h-1.977v-1.92h2.095c.118 0 .197-.15.197-.27V.27c0-.16-.118-.27-.197-.27h-2.9c-.126 0-.197.16-.197.27z"/><use xlink:href="#B" x="11.533"/></g><defs ><path id="B" d="M13.98 4.436c.55-.322.945-1.085.945-2.105 0-.677-.158-1.257-.48-1.686-.315-.43-.74-.644-1.23-.644h-1.504c-.118 0-.197.14-.197.27v7.4c0 .172.1.27.197.27h.607c.118 0 .197-.15.197-.27V4.65h.512l.906 3.126c.032.097.1.16.19.16h.607c.102 0 .197-.118.197-.27 0-.032-.008-.064-.016-.097zm-1.465-3.072h.7c.488.01.71.236.71.967 0 .623-.205.956-.693.956h-.717z"/></defs></svg>
[L175] <img itemprop="logo" id="logosrc" src="https://static-sg-cdn.eporner.com/new/logo.svg" alt="EP

## ?? Assistant

Assistant A.T.: 20261201-13:04:42

Yes. I think you've identified a very plausible reason for the difference between the saved page and the live YouTube page.

**My main suspicion is that the live page changes the element underneath your mouse when the thumbnail starts moving.**

On the saved page, the mouse is over a normal `<img>`, so the original script succeeds. On the live page, YouTube can display a moving thumbnail preview. The visible preview may be a `<video>` or another overlay element, even though the original thumbnail image is still present in the DOM.

Your current script has this restriction:

```js
const img = el &&
  (el.tagName === 'IMG' ? el : el.closest('img'));

if (!img) {
  balloon.style.display = 'none';
  return;
}
```

If the element under the pointer is a video or overlay, this returns no image, and the inspector disappears.

Your saved HTML confirms that YouTube uses thumbnail containers around the image, including `ytThumbnailViewModelImage`, and separate thumbnail overlay elements. It also contains modern video-card structures. <FileCite ref_id="turn6file0" /> <FileCite ref_id="turn6file3" />

I would change the fundamental rule:

**Don't require the mouse to be over an `<img>`. Require it to be over a visible media viewport of a reasonable size.**

## 1. Add a bounding-box overlay

Put this after the existing `balloon` creation code:

```js
const viewportBox = document.createElement('div');

Object.assign(viewportBox.style, {
  position: 'fixed',
  zIndex: '2147483646',
  display: 'none',
  pointerEvents: 'none',
  border: '3px solid #00e5ff',
  background: 'rgba(0, 229, 255, 0.06)',
  boxSizing: 'border-box'
});

document.documentElement.appendChild(viewportBox);
```

The cyan rectangle will indicate the actual media viewport being inspected.

## 2. Replace the image-only detection with this

This searches for an image, video or canvas underneath the pointer. It also checks nearby ancestors for the thumbnail's media element.

```js
const MIN_VIEW_W = 48;
const MIN_VIEW_H = 30;
const MAX_VIEW_W = 1800;
const MAX_VIEW_H = 1400;

function validViewport(el, x, y) {
  if (!el || el === balloon || balloon.contains(el))
    return false;

  const r = el.getBoundingClientRect();

  if (
    r.width < MIN_VIEW_W ||
    r.height < MIN_VIEW_H ||
    r.width > MAX_VIEW_W ||
    r.height > MAX_VIEW_H
  ) return false;

  if (
    x < r.left || x > r.right ||
    y < r.top || y > r.bottom
  ) return false;

  const st = getComputedStyle(el);

  if (
    st.display === 'none' ||
    st.visibility === 'hidden' ||
    +st.opacity === 0
  ) return false;

  return true;
}

function findVisualAtPoint(x, y) {
  const hits = document.elementsFromPoint(x, y);

  for (const hit of hits) {
    if (balloon.contains(hit)) continue;

    // Directly hit media element.
    let node = hit;

    for (let depth = 0;
         node && depth < 8;
         depth++, node = node.parentElement) {

      if (
        node.matches &&
        node.matches('img,video,canvas') &&
        validViewport(node, x, y)
      ) {
        return {
          visual: node,
          rect: node.getBoundingClientRect(),
          card: findCard(node)
        };
      }
    }

    // The pointer may be over a thumbnail overlay.
    // Look inside its nearest reasonable container.
    node = hit;

    for (let depth = 0;
         node && depth < 7;
         depth++, node = node.parentElement) {

      if (!node.querySelectorAll) continue;

      const media = [
        ...node.querySelectorAll('img,video,canvas')
      ];

      const candidates = media.filter(el =>
        validViewport(el, x, y)
      );

      if (candidates.length) {
        candidates.sort((a, b) => {
          const ra = a.getBoundingClientRect();
          const rb = b.getBoundingClientRect();

          return (ra.width * ra.height) -
                 (rb.width * rb.height);
        });

        const visual = candidates[0];

        return {
          visual,
          rect: visual.getBoundingClientRect(),
          card: findCard(visual)
        };
      }
    }
  }

  return null;
}
```

## 3. Change the report function

Change:

```js
function report(img) {
  const imgRect = img.getBoundingClientRect();
```

to:

```js
function report(img, visualRect) {
  const imgRect = visualRect || img.getBoundingClientRect();
```

Then change these two lines:

```js
`Alt : ${shortText(img.alt || '(empty)', 120)}`,
`Src : ${shortText(img.currentSrc || img.src, 180)}`,
```

to:

```js
`Tag : ${img.tagName}`,
`Alt : ${shortText(img.alt || '(empty)', 120)}`,
`Src : ${shortText(img.currentSrc || img.src || '(no direct image source)', 180)}`,
```

The rest of `report()` can stay the same. The metadata and geometric functions can now work with a video or canvas element as their input, too.

## 4. Replace the `update()` function

```js
function update() {
  if (paused) return;

  const found = findVisualAtPoint(mouseX, mouseY);

  if (!found) {
    balloon.style.display = 'none';
    viewportBox.style.display = 'none';
    return;
  }

  const { visual, rect } = found;

  // Draw the actual media viewport.
  Object.assign(viewportBox.style, {
    display: 'block',
    left: rect.left + 'px',
    top: rect.top + 'px',
    width: rect.width + 'px',
    height: rect.height + 'px'
  });

  balloon.textContent = report(visual, rect);
  balloon.style.display = 'block';

  balloon.style.left =
    Math.max(
      4,
      Math.min(mouseX + 16, innerWidth - 580)
    ) + 'px';

  balloon.style.top =
    Math.max(
      4,
      Math.min(mouseY + 16, innerHeight - 200)
    ) + 'px';
}
```

## 5. What I expect to happen

<box border radius="lg" gap={3} padding={3}>
  <row align="center" justify="between">
    **Saved YouTube page**
    <badge color="success">Likely works</badge>
  </row>
  <box background="surface-secondary" radius="md" padding={2} gap={1}>
    <box background="#303b43" radius="md" padding={3} align="center">
      <icon name="image" color="#67e8f9" size="2xl"/>
      <text color="#e5e7eb" weight="medium" size="sm">Static thumbnail (IMG)</text>
      <text color="#a3a3a3" size="xs">Pointer detects IMG</text>
    </box>
    <text color="success" size="xs">Inspector finds nearby title and author</text>
  </box>
  <divider color="subtle"/>
  <row align="center" justify="between">
    **Live YouTube page**
    <badge color="warning">Previous script may fail</badge>
  </row>
  <box background="surface-secondary" radius="md" padding={2} gap={1}>
    <box border={{size:2,color:"#00e5ff"}} radius="md" padding={3} align="center">
      <icon name="video" color="#67e8f9" size="2xl"/>
      <text color="#e5e7eb" weight="medium" size="sm">Moving thumbnail preview (VIDEO / overlay)</text>
      <text color="#a3a3a3" size="xs">New detector searches media viewport</text>
    </box>
    <text color="success" size="xs">Cyan bounding box shows the inspected viewport</text>
  </box>
</box>

## 6. My next recommendation

There is one further improvement I'd like to make after testing: **inspect the entire thumbnail container, not just its IMG or VIDEO child.**

For example, YouTube's live thumbnail may have:
- A static image.
- A moving preview video.
- A hover overlay.
- Duration badges and other controls.

Those elements can occupy the same visual rectangle. The best solution is to identify their common thumbnail container and use that container's rectangle as the viewport.

For now, try this patch on both the saved and live YouTube pages. In particular, tell me what the balloon reports for `Tag` when the live thumbnail is moving: `VIDEO`, `IMG`, or something else. That one observation will tell us which detection path to improve next.

## ?? User

User A.T.: 20261201-13:04:32

**changes the element underneath your mouse when the thumbnail starts moving**     ---yes ;  and is my viewport object approach viable   ?

## ?? Assistant

Assistant A.T.: 20261201-13:05:35

Yes! In fact, I think your **viewport-object approach is better than the image-only approach** for this problem.

The important distinction is that we should stop thinking of the target as an image element and start thinking of it as a **visual region on the webpage**.

## 1. What I mean by a viewport object

Imagine a YouTube thumbnail:

<box border radius="lg" padding={3} gap={2}>
  <text weight="medium">One visual viewport, several DOM elements</text>
  <box border={{size:2,color:"#06b6d4"}} radius="md" padding={2} gap={2}>
    <box background="surface-secondary" radius="md" padding={3} align="center" gap={1}>
      <icon name="image" size="2xl" color="#06b6d4"/>
      **Static IMG**
      <text size="xs" color="secondary">Original thumbnail</text>
    </box>
    <box background="surface-secondary" radius="md" padding={3} align="center" gap={1}>
      <icon name="video" size="2xl" color="#06b6d4"/>
      **Moving VIDEO**
      <text size="xs" color="secondary">Hover preview</text>
    </box>
    <box background="surface-secondary" radius="md" padding={2}>
      <text size="xs" color="secondary" textAlign="center">Other overlays, badges, controls...</text>
    </box>
  </box>
  <text color="secondary" size="xs">The cyan boundary represents the viewport object, not an individual DOM element.</text>
</box>

The viewport object represents the entire visual area, regardless of which child element currently receives the mouse event.

## 2. Why this is more powerful

Compare the two approaches:

| Old approach | Viewport approach |
|---|---|
| Find an IMG | Find a visual region |
| Pointer must hit IMG | Pointer can hit any child |
| IMG may disappear behind preview | Region remains identifiable |
| Use IMG rectangle | Use common viewport rectangle |
| Extract text around IMG | Extract text around viewport |

This also makes the script more suitable for other websites.

For example, a product card might contain an image, a GIF, a video preview, and several overlay buttons. All of them can belong to one viewport.

## 3. My proposed architecture

I'd separate the script into four stages:

<box border radius="lg" padding={3} gap={2}>
  <box background="surface-secondary" radius="md" padding={3} align="center">
    **Stage 1 — Pointer detection**

    <text color="secondary" size="xs">Get all elements under the mouse using elementsFromPoint()</text>
  </box>
  <box align="center">
    <icon name="arrow-down" color="secondary" />
  </box>
  <box background="surface-secondary" radius="md" padding={3} align="center">
    **Stage 2 — Viewport discovery**

    <text color="secondary" size="xs">Find the smallest plausible media container with a valid size and geometry</text>
  </box>
  <box align="center">
    <icon name="arrow-down" color="secondary" />
  </box>
  <box background="surface-secondary" radius="md" padding={3} align="center">
    **Stage 3 — Text association**

    <text color="secondary" size="xs">Search the viewport's parent card for title, author and nearby text</text>
  </box>
  <box align="center">
    <icon name="arrow-down" color="secondary" />
  </box>
  <box background="surface-secondary" radius="md" padding={3} align="center">
    **Stage 4 — Inspector**

    <text color="secondary" size="xs">Draw bounding rectangle and display extracted text</text>
  </box>
</box>

## 4. One important technical detail

I would not define a viewport as simply the nearest ancestor of an IMG or VIDEO.

That can accidentally select an entire page section or an entire grid.

Instead, use these criteria:

- It contains the pointer.
- Its dimensions fall within configurable limits.
- It contains one or more visual media elements.
- Its aspect ratio is plausible for a media region.
- Its rectangle is reasonably close to the actual media element.
- It is the smallest qualifying container, unless a larger common container clearly represents the media region.

Also, we should retain the viewport's DOM element as an object:

```js
const viewport = {
    element: container,
    rect: container.getBoundingClientRect(),
    media: [...container.querySelectorAll(
        'img, video, canvas'
    )],
    pointerElement: document.elementFromPoint(
        mouseX, mouseY
    )
};
```

This is more useful than storing only an image reference.

**My recommendation:** make the viewport object the central object of the entire inspector. Then both image detection and text extraction become secondary operations around that object. The next useful test would be to draw both rectangles temporarily: the actual media element in red and the proposed viewport in cyan. That will reveal whether our viewport discovery is selecting the right region.

## ?? User

User A.T.: 20261201-13:04:56

try do ?

## ?? Assistant

Assistant A.T.: 20261201-13:06:22

Let's try it as **version 0.6 — Viewport-Based Inspector**.

This version no longer requires the mouse to be directly over an `IMG`. It tries to identify the visual media under the pointer, then finds its enclosing viewport.

I've also added two diagnostic rectangles:

- **Red:** the actual media element (`IMG`, `VIDEO`, or `CANVAS`).
- **Cyan:** the detected viewport/container.

This lets us see whether the viewport detection is working before we fine-tune text extraction.

<CodeBlock language="javascript" editable>
// ==UserScript==
// @name         Viewport-Based Text Inspector
// @namespace    viewport-text-inspector
// @version      0.6
// @description  Detect media viewports and inspect nearby text
// @match        *://*/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
    'use strict';

    const CONFIG = {
        minWidth: 48,
        minHeight: 30,
        maxWidth: 1800,
        maxHeight: 1400,
        maxAncestorDepth: 7,
        maxTextLength: 1800,
        updateDelay: 70
    };

    let paused = false;
    let lastPoint = { x: 0, y: 0 };
    let timer = null;
    let lastSignature = '';

    // --------------------------------------------------
    // UI
    // --------------------------------------------------

    const balloon = document.createElement('div');
    Object.assign(balloon.style, {
        position: 'fixed',
        zIndex: '2147483647',
        maxWidth: '520px',
        maxHeight: '55vh',
        overflow: 'auto',
        padding: '10px',
        background: 'rgba(20,20,20,.96)',
        color: '#fff',
        border: '1px solid #888',
        borderRadius: '7px',
        font: '12px/1.45 Consolas, monospace',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        pointerEvents: 'none',
        display: 'none'
    });

    const viewportBox = document.createElement('div');
    Object.assign(viewportBox.style, {
        position: 'fixed',
        zIndex: '2147483645',
        border: '2px solid cyan',
        pointerEvents: 'none',
        display: 'none',
        boxSizing: 'border-box'
    });

    const mediaBox = document.createElement('div');
    Object.assign(mediaBox.style, {
        position: 'fixed',
        zIndex: '2147483646',
        border: '2px solid red',
        pointerEvents: 'none',
        display: 'none',
        boxSizing: 'border-box'
    });

    document.documentElement.append(
        viewportBox,
        mediaBox,
        balloon
    );

    function setBox(box, rect) {
        if (!rect || rect.width <= 0 || rect.height <= 0) {
            box.style.display = 'none';
            return;
        }

        Object.assign(box.style, {
            display: 'block',
            left: rect.left + 'px',
            top: rect.top + 'px',
            width: rect.width + 'px',
            height: rect.height + 'px'
        });
    }

    function moveBalloon(x, y) {
        const margin = 15;
        let left = x + 18;
        let top = y + 18;

        if (left + 530 > innerWidth) left = x - 535;
        if (top + 250 > innerHeight) top = y - 260;

        balloon.style.left = Math.max(margin, left) + 'px';
        balloon.style.top = Math.max(margin, top) + 'px';
    }

    // --------------------------------------------------
    // Helpers
    // --------------------------------------------------

    const MEDIA_SELECTOR = 'img, video, canvas';

    function visible(el) {
        if (!el || !el.getBoundingClientRect) return false;

        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);

        return (
            r.width >= CONFIG.minWidth &&
            r.height >= CONFIG.minHeight &&
            r.width <= CONFIG.maxWidth &&
            r.height <= CONFIG.maxHeight &&
            s.display !== 'none' &&
            s.visibility !== 'hidden' &&
            Number(s.opacity) > 0
        );
    }

    function containsPoint(rect, x, y) {
        return (
            x >= rect.left &&
            x <= rect.right &&
            y >= rect.top &&
            y <= rect.bottom
        );
    }

    function getMediaFromHit(hit, x, y) {
        if (!hit) return null;

        // First: the element actually receiving the pointer.
        if (hit.matches?.(MEDIA_SELECTOR) && visible(hit)) {
            const r = hit.getBoundingClientRect();
            if (containsPoint(r, x, y)) return hit;
        }

        // Next: media inside the hit element or its ancestors.
        let node = hit;

        for (let depth = 0;
             node && depth <= CONFIG.maxAncestorDepth;
             depth++, node = node.parentElement) {

            if (node.matches?.(MEDIA_SELECTOR) && visible(node)) {
                const r = node.getBoundingClientRect();
                if (containsPoint(r, x, y)) return node;
            }

            if (!node.querySelectorAll) continue;

            const candidates = node.querySelectorAll(MEDIA_SELECTOR);

            // Avoid searching enormous page sections.
            for (let i = 0; i < Math.min(candidates.length, 30); i++) {
                const media = candidates[i];

                if (!visible(media)) continue;

                const r = media.getBoundingClientRect();

                if (containsPoint(r, x, y)) return media;
            }
        }

        return null;
    }

    // --------------------------------------------------
    // Stage 1: identify the media under the pointer
    // --------------------------------------------------

    function findMediaAtPoint(x, y) {
        const hits = document.elementsFromPoint(x, y);

        for (const hit of hits) {
            const media = getMediaFromHit(hit, x, y);
            if (media) return media;
        }

        return null;
    }

    // --------------------------------------------------
    // Stage 2: discover the viewport object
    // --------------------------------------------------

    function findViewport(media, x, y) {
        const mediaRect = media.getBoundingClientRect();

        let best = {
            element: media,
            rect: mediaRect,
            score: Infinity
        };

        let node = media.parentElement;

        for (let depth = 1;
             node && depth <= CONFIG.maxAncestorDepth;
             depth++, node = node.parentElement) {

            if (node === document.body ||
                node === document.documentElement) break;

            const r = node.getBoundingClientRect();

            if (!visible(node)) continue;
            if (!containsPoint(r, x, y)) continue;

            // Candidate must contain the media rectangle.
            const tolerance = 8;

            const containsMedia =
                r.left <= mediaRect.left + tolerance &&
                r.top <= mediaRect.top + tolerance &&
                r.right >= mediaRect.right - tolerance &&
                r.bottom >= mediaRect.bottom - tolerance;

            if (!containsMedia) continue;

            const area = r.width * r.height;
            const mediaArea = mediaRect.width * mediaRect.height;

            // Reject containers much larger than the media.
            if (area > mediaArea * 5) continue;

            const score =
                area +
                depth * mediaArea * 0.015;

            if (score < best.score) {
                best = {
                    element: node,
                    rect: r,
                    score
                };
            }
        }

        return best;
    }

    // --------------------------------------------------
    // Stage 3: find the surrounding card
    // --------------------------------------------------

    function findCard(viewport) {
        let node = viewport;
        let best = viewport;

        for (let i = 0; node && i < 7; i++) {
            const text = (node.innerText || '').trim();

            if (text.length >= 10 && text.length <= 2500) {
                best = node;
                break;
            }

            node = node.parentElement;
        }

        return best;
    }

    function cleanText(value) {
        return (value || '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    // --------------------------------------------------
    // Stage 4: extract title and author
    // --------------------------------------------------

    function extractMetadata(card, media) {
        const titleSelectors = [
            '#video-title',
            'h1',
            'h2',
            'h3',
            '[class*="Title"]',
            '[class*="title"]',
            '[title]'
        ];

        const authorSelectors = [
            '#channel-name',
            'ytd-channel-name',
            '[class*="ChannelName"]',
            '[class*="channel-name"]',
            '[class*="Author"]',
            '[class*="author"]',
            '[class*="Uploader"]',
            '[class*="uploader"]'
        ];

        let title = '';
        let author = '';

        for (const selector of titleSelectors) {
            const el = card.querySelector(selector);
            if (!el) continue;

            title = cleanText(
                el.getAttribute('title') ||
                el.getAttribute('aria-label') ||
                el.innerText ||
                el.textContent
            );

            if (title.length >= 3 && title.length < 300) break;
            title = '';
        }

        // YouTube modern lockup / Shorts support.
        if (!title) {
            const ytTitle = card.querySelector(
                '.ytLockupMetadataViewModelTitle,' +
                '.yt-core-attributed-string'
            );

            if (ytTitle) {
                title = cleanText(ytTitle.innerText || ytTitle.textContent);
            }
        }

        for (const selector of authorSelectors) {
            const el = card.querySelector(selector);
            if (!el) continue;

            author = cleanText(el.innerText || el.textContent);

            if (author.length >= 2 && author.length < 150) break;
            author = '';
        }

        const link =
            media.closest('a[href]') ||
            card.querySelector('a[href]');

        return {
            title,
            author,
            link: link?.href || ''
        };
    }

    // --------------------------------------------------
    // Diagnostic output
    // --------------------------------------------------

    function describeElement(el) {
        if (!el) return '(none)';

        const r = el.getBoundingClientRect();

        return [
            `Tag: ${el.tagName}`,
            `ID: ${el.id || '(none)'}`,
            `Class: ${String(el.className || '').toString().slice(0, 180)}`,
            `Size: ${Math.round(r.width)} x ${Math.round(r.height)}`
        ].join('\n');
    }

    function report(media, viewport, card, pointerElement) {
        const meta = extractMetadata(card, media);

        const mediaRect = media.getBoundingClientRect();
        const viewportRect = viewport.getBoundingClientRect();

        const mediaSource =
            media.currentSrc ||
            media.src ||
            media.getAttribute('src') ||
            media.getAttribute('poster') ||
            '(no direct src)';

        const cardText = cleanText(
            card.innerText || card.textContent
        ).slice(0, CONFIG.maxTextLength);

        const output = [
            '=== VIEWPORT INSPECTOR v0.6 ===',
            '',
            `Status: ${paused ? 'PAUSED' : 'RUNNING'}`,
            '',
            '--- POINTER ELEMENT ---',
            describeElement(pointerElement),
            '',
            '--- MEDIA ELEMENT (RED) ---',
            describeElement(media),
            `Source: ${mediaSource}`,
            '',
            '--- VIEWPORT OBJECT (CYAN) ---',
            describeElement(viewport),
            `Rect: ${Math.round(viewportRect.left)}, ${Math.round(viewportRect.top)}`,
            '',
            '--- METADATA ---',
            `Title: ${meta.title || '(not found)'}`,
            `Author: ${meta.author || '(not found)'}`,
            `Link: ${meta.link || '(not found)'}`,
            '',
            '--- CARD TEXT ---',
            cardText || '(no text found)',
            '',
            'Ctrl+7 = pause / resume'
        ].join('\n');

        if (output !== lastSignature) {
            balloon.textContent = output;
            lastSignature = output;
        }
    }

    // --------------------------------------------------
    // Main pointer inspection
    // --------------------------------------------------

    function update() {
        timer = null;

        if (paused) return;

        const { x, y } = lastPoint;
        const hits = document.elementsFromPoint(x, y);
        const pointerElement = hits[0] || null;

        const media = findMediaAtPoint(x, y);

        if (!media) {
            viewportBox.style.display = 'none';
            mediaBox.style.display = 'none';
            balloon.style.display = 'none';
            lastSignature = '';
            return;
        }

        const viewportInfo = findViewport(media, x, y);
        const viewport = viewportInfo.element;
        const card = findCard(viewport);

        setBox(mediaBox, media.getBoundingClientRect());
        setBox(viewportBox, viewport.getBoundingClientRect());

        report(media, viewport, card, pointerElement);

        balloon.style.display = 'block';
        moveBalloon(x, y);
    }

    document.addEventListener('mousemove', event => {
        lastPoint = {
            x: event.clientX,
            y: event.clientY
        };

        if (!paused && !timer) {
            timer = setTimeout(update, CONFIG.updateDelay);
        }
    }, true);

    // --------------------------------------------------
    // Ctrl+7 pause / resume
    // --------------------------------------------------

    document.addEventListener('keydown', event => {
        if (event.ctrlKey && event.code === 'Digit7') {
            event.preventDefault();
            event.stopPropagation();

            paused = !paused;

            if (paused) {
                balloon.textContent += '\n\n[ PAUSED — Ctrl+7 to resume ]';
            } else {
                lastSignature = '';
                update();
            }
        }
    }, true);

    console.log('[Viewport Inspector] v0.6 loaded');
})();
</CodeBlock>

## How to test it

1. Replace the old script with this version and enable it.
2. Move the mouse over a YouTube thumbnail.
3. Wait for the moving preview to start.
4. Watch the two rectangles.

<row align="center" gap={3}>
  <row align="center" gap={1}>
    <box size="12px" background="#ef4444" radius="xs"/>
    <text size="xs" weight="medium">Red = media</text>
  </row>
  <row align="center" gap={1}>
    <box size="12px" background="#06b6d4" radius="xs"/>
    <text size="xs" weight="medium">Cyan = viewport</text>
  </row>
</row>

5. Press **Ctrl+7** to freeze the diagnostic display.

## What I want to learn from the test

There are three possible outcomes:

- **A.** Red changes from the static image to the video, while cyan stays around the same region. Excellent: viewport detection is working.
- **B.** Red disappears when the preview starts. The moving preview is probably not exposed as a normal `IMG`, `VIDEO`, or `CANVAS` in the accessible DOM.
- **C.** Cyan expands to cover a large card or page region. Our viewport-selection algorithm needs tighter boundaries.

One important limitation: this first version detects ordinary DOM media. CSS background images and media hidden inside inaccessible shadow DOM are not yet covered.

**Please test the moving YouTube thumbnail first.** A screenshot showing the red and cyan rectangles will tell us exactly which part of the algorithm needs improving.

## ?? User

User A.T.: 20261201-13:07:05

hi where is the 0.6 zip  ?

## ?? Assistant

Assistant A.T.: 20261201-13:08:24

You're right — I gave you the **v0.6 script**, but I haven't packaged it into a ZIP file. Sorry about that.

There is no v0.6 ZIP attached yet. I can package the complete Tampermonkey script as:

`Viewport-Text-Inspector-v0.6.zip`

It will contain the `.user.js` file, ready to import into Tampermonkey.

## ?? User

User A.T.: 20261201-13:10:23

ok , how to enlarge the hovering text bar , or when i paused it , how to let the scroll works , ?  curr it is not working   ?

## ?? Assistant

Assistant A.T.: 20261201-13:11:37

Yes. There are two separate things to change in v0.6:

1. **Enlarge the hovering text bar** so it can display more text.
2. **Allow mouse interaction when paused**, so you can scroll inside the text bar.

The second issue is caused by `pointerEvents: 'none'`. It makes the balloon ignore your mouse wheel.

### 1. Enlarge the text bar

Find this section:

```js
maxWidth: '520px',
maxHeight: '55vh',
overflow: 'auto',
```

Replace it with:

```js
width: '720px',
maxWidth: 'calc(100vw - 30px)',
maxHeight: '80vh',
overflowX: 'hidden',
overflowY: 'auto',
overscrollBehavior: 'contain',
font: '14px/1.5 Consolas, monospace',
```

### 2. Make scrolling work when paused

Find your `Ctrl+7` handler:

```js
document.addEventListener('keydown', event => {
    if (event.ctrlKey && event.code === 'Digit7') {
        event.preventDefault();
        event.stopPropagation();

        paused = !paused;

        if (paused) {
            balloon.textContent += '\n\n[ PAUSED — Ctrl+7 to resume ]';
        } else {
            lastSignature = '';
            update();
        }
    }
}, true);
```

Replace it with:

```js
document.addEventListener('keydown', event => {
    if (event.ctrlKey && event.code === 'Digit7') {
        event.preventDefault();
        event.stopPropagation();

        paused = !paused;

        if (paused) {
            // Allow mouse wheel and scrollbar interaction.
            balloon.style.pointerEvents = 'auto';
            balloon.style.cursor = 'text';

            balloon.textContent +=
                '\n\n[ PAUSED — Scroll freely. Ctrl+7 to resume ]';

        } else {
            // Let mouse interaction pass through again.
            balloon.style.pointerEvents = 'none';
            balloon.style.cursor = 'default';

            lastSignature = '';
            update();
        }
    }
}, true);
```

### 3. Optional: give the balloon more room near the screen edges

Find `moveBalloon()` and replace its positioning calculations with:

```js
function moveBalloon(x, y) {
    const margin = 15;
    const barWidth = 740;
    const barHeight = Math.min(innerHeight * 0.8, 700);

    let left = x + 18;
    let top = y + 18;

    if (left + barWidth > innerWidth) {
        left = x - barWidth - 18;
    }

    if (top + barHeight > innerHeight) {
        top = y - barHeight - 18;
    }

    balloon.style.left = Math.max(margin, left) + 'px';
    balloon.style.top = Math.max(margin, top) + 'px';
}
```

<badge color="success">Expected result</badge>

- Normal mode: balloon follows your mouse, and the page receives mouse events.
- Paused mode: balloon stays still, and you can scroll its text using the mouse wheel or scrollbar.
- Ctrl+7 again: resumes normal inspection.

One useful future improvement would be to let you resize the balloon manually by dragging its bottom-right corner.

## ?? User

User A.T.: 20261201-13:13:29

ok, is that possible to also fetch the 'major size' image in it ,and disp on the hovering UI?

## ?? Assistant

Assistant A.T.: 20261201-13:14:33

Yes! We can add this to v0.6. The hovering UI can display the **major (largest-resolution) image associated with the current viewport**, alongside the extracted text.

I suggest displaying it like this:

<box border radius="lg" padding={3} gap={3}>
  **Viewport Inspector**
  <box background="surface-secondary" radius="md" padding={2} gap={2}>
    <AsyncImage query="cinematic landscape mountain lake video thumbnail" aspectRatio="16:9" width="100%" />
    <text color="secondary" size="xs">Major-size image preview (illustrative)</text>
  </box>
  **Title:** Example video title

  **Author:** Example channel

  **Image information:**
  - Original image URL
  - Natural width × height
  - Displayed width × height
  - Image source type
</box>

### How I'd find the major-size image

Rather than simply using the currently displayed thumbnail, the script should:

1. Collect image candidates inside the detected viewport and its surrounding card.
2. Check `currentSrc`, `src`, `srcset`, and `data-*` image attributes.
3. Compare their natural dimensions and select the largest available image.
4. Display that image in the floating inspector.
5. Fall back to the current thumbnail if no larger version is available.

For YouTube, this is particularly useful because a thumbnail may have several resolutions, such as:

- `default.jpg` — 120 × 90
- `mqdefault.jpg` — 320 × 180
- `hqdefault.jpg` — 480 × 360
- `maxresdefault.jpg` — often 1280 × 720

These are examples, not guaranteed available sizes.

### One important distinction

Do you mean:

**A.** The largest-resolution image available for that thumbnail/video.

**B.** The largest image element physically displayed inside the viewport.

I recommend **A**. It gives you a better-quality image preview, even when the page itself displays a small thumbnail.

## ?? User

User A.T.: 20261201-13:14:44

**.** The largest-resolution image in curr bounding box

## ?? Assistant

Assistant A.T.: 20261201-13:16:03

Got it. You mean **the largest-resolution image among all images inside the current cyan bounding box**, not the largest image available elsewhere on the website.

I'll use this rule for v0.7:

1. Collect all `IMG` elements inside the cyan viewport.
2. Read each image's `naturalWidth` and `naturalHeight`.
3. Rank them by natural pixel area (`naturalWidth × naturalHeight`).
4. Select the largest-resolution image.
5. Display it inside the hovering balloon, above the text information.
6. Show its original dimensions and image URL.
7. If there are no valid images, display the current media preview as a fallback.

**Important:** A `VIDEO` element isn't an image, so it won't compete with images in this ranking.

One detail: I'll use the image's natural resolution, not its CSS display size. That way a 1280 × 720 image displayed at 160 × 90 still wins over a 320 × 180 image.

This will be the image-selection rule for the next version.

## ?? User

User A.T.: 20261201-13:15:44

move the card text to top , then the image , then other info

## ?? Assistant

Assistant A.T.: 20261201-13:16:53

Absolutely. I'll arrange the v0.7 hovering panel in this order:

<box border radius="lg" padding={3} gap={3}>
  **1. Card text** <badge color="success">Top</badge>
  <box background="surface-secondary" radius="md" padding={2}>
    Video title, channel name, and all text extracted from the card.
  </box>
  <divider color="subtle"/>
  **2. Largest-resolution image**
  <AsyncImage query="cinematic mountain lake landscape video thumbnail" aspectRatio="16:9" width="100%"/>
  <text color="secondary" size="xs">Image selected from inside the cyan bounding box.</text>
  <divider color="subtle"/>
  **3. Other information**
  - Media element type
  - Image natural dimensions
  - Image URL
  - Viewport dimensions and DOM details
  - Pointer element information
</box>

I'll preserve the Ctrl+7 pause/resume and scrolling behavior.

One additional improvement: the card text should remain fully readable and scrollable even when the image is very large.

## Attachments

- YouTube ---- myaccount - 20261201 https___www.youtube.com_.html
- HD Porn Videos - Full High Definition Movies _ EPORNER ytc_none ---- 20261201 time125833 https___www.eporner.com_.html
