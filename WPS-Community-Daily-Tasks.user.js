// ==UserScript==
// @name         WPS 社区每日任务
// @namespace    https://github.com/ruilin365/WPS-Community-Daily-tasks
// @homepageURL  https://github.com/ruilin365/WPS-Community-Daily-tasks
// @supportURL   https://github.com/ruilin365/WPS-Community-Daily-tasks/issues
// @updateURL    https://raw.githubusercontent.com/ruilin365/WPS-Community-Daily-tasks/main/WPS-Community-Daily-Tasks.user.js
// @downloadURL  https://raw.githubusercontent.com/ruilin365/WPS-Community-Daily-tasks/main/WPS-Community-Daily-Tasks.user.js
// @icon         https://bbs.wps.cn/favicon.ico
// @version      1.0.1
// @description  WPS 社区每日任务：每日签到、打卡领会员、天天抽奖、会员试用、任务中心领奖。打开 bbs.wps.cn 自动完成，活动地址不硬编码。
// @author       ruilin365
// @match        https://bbs.wps.cn/*
// @match        https://personal-act.wps.cn/rubik2/portal/*
// @match        https://personal-bus.wps.cn/*
// @connect      personal-bus.wps.cn
// @connect      personal-act.wps.cn
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_notification
// @grant        GM_openInTab
// @grant        GM_xmlhttpRequest
// @grant        GM_cookie
// @grant        GM_addValueChangeListener
// @grant        GM_removeValueChangeListener
// @grant        unsafeWindow
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  var CFG = {
    fallbackActivityUrl: "https://personal-act.wps.cn/rubik2/portal/HD2025031821201822/YM2025031821202008?cs_from=&position=pc_rwzx_wpssq",
    userStatUrl: "https://personal-bus.wps.cn/sign_in/v1/user_stat",
    encryptKeyUrl: "https://personal-bus.wps.cn/sign_in/v1/encrypt/key",
    signInUrl: "https://personal-bus.wps.cn/sign_in/v1/sign_in",
    communityInitialDelayMs: 350,
    communityRetryMs: 150,
    communityWaitMs: 10000,
    requestTimeoutMs: 12000,
    attemptCooldownMs: 5 * 60 * 1000,
    activityRetryMs: 250,
    activityWaitMs: 120000,
    buttonReadyDelayMs: 400,
    clickRetryMs: 3500,
    maxClickAttempts: 6,
    closeDelayMs: 1500,
    successToastMs: 3200,
    activityApiBase: "https://personal-act.wps.cn/activity-rubik/activity",
    taskGapMs: 3200,
    taskRetryGapMs: 1500,
    taskCenterGapMs: 900,
    taskStartWaitMs: 6000,
    logPrefix: "[WPS 每日任务]"
  };

  var KEY_SUCCESS_DAY = "wps_cdt_success_day";
  var KEY_ATTEMPT_DAY = "wps_cdt_attempt_day";
  var KEY_ATTEMPT_TIME = "wps_cdt_attempt_time";
  var KEY_LAST_ACTIVITY_URL = "wps_cdt_last_activity_url";
  var KEY_ACTIVITY_EVENT = "wps_cdt_activity_event";
  var KEY_LAST_PATH = "wps_cdt_last_path";
  var KEY_ACT_REGISTRY = "wps_cdt_act_registry";
  var KEY_TASK_STATE = "wps_cdt_task_state";
  var KEY_RUN_INFO = "wps_cdt_run_info";
  var KEY_TC_RAW = "wps_cdt_tc_raw";
  var KEY_TC_COMP = "wps_cdt_tc_comp";
  var SCRIPT_VERSION = "1.0.1";
  var KEY_BOARD = "wps_cdt_board";
  var KEY_PANEL_HIDDEN = "wps_cdt_panel_hidden";
  var KEY_PANEL_COLLAPSED = "wps_cdt_panel_collapsed";
  var KEY_ALLOW_INTEGRAL = "wps_cdt_allow_integral_lottery";
  var PANEL_ID = "wps-cdt-board";
  var PANEL_TEXT_ID = "wps-cdt-board-text";
  var AUTO_PARAM = "__wps_auto_sign";
  var TOAST_ID = "wps-auto-sign-toast";
  var communityStateObserver = null;
  var communitySignedStateActive = false;
  var communityOriginalStates = new WeakMap();

  var RE_SIGN = /\u7b7e\u5230|sign/i;
  var RE_CLICK_SIGN = /^(?:\u70b9\u51fb\u7b7e\u5230|\u7acb\u5373\u7b7e\u5230|\u9a6c\u4e0a\u7b7e\u5230|\u7b7e\u5230)$/;
  var RE_SUCCESS_BUTTON = /^(?:\u5df2\u7b7e\u5230|\u4eca\u65e5\u5df2\u7b7e\u5230?|\u660e\u65e5\u518d\u6765)$/;
  var RE_SUCCESS_NOTICE = /\u7b7e\u5230\u6210\u529f|\u4eca\u65e5\u5df2\u7b7e\u5230|\u4eca\u5929\u5df2\u7b7e\u5230|\u60a8\u5df2\u7b7e\u5230|\u5df2\u5b8c\u6210\u7b7e\u5230|\u660e\u65e5\u518d\u6765|\u8bf7\u52ff\u91cd\u590d\u7b7e\u5230/;
  var RE_SUCCESS_SHORT = /^(?:\u7b7e\u5230\u6210\u529f|\u4eca\u65e5\u5df2\u7b7e\u5230?|\u4eca\u5929\u5df2\u7b7e\u5230?|\u60a8\u5df2\u7b7e\u5230|\u5df2\u5b8c\u6210\u7b7e\u5230|\u660e\u65e5\u518d\u6765|\u8bf7\u52ff\u91cd\u590d\u7b7e\u5230)[\uff01!\u3002.]?$/;
  var RE_ALREADY_SIGNED_RESPONSE = /has\s*sign|already\s*signed|\u5df2\u7b7e\u5230|\u5df2\u7b7e|\u91cd\u590d\u7b7e\u5230/i;

  registerMenus();
  renderBoard();

  if (typeof GM_addValueChangeListener === "function") {
    try {
      GM_addValueChangeListener(KEY_BOARD, function () { renderBoard(); });
      GM_addValueChangeListener(KEY_PANEL_HIDDEN, function () { renderBoard(); });
    } catch (_err) {
      log("panel listeners unavailable", _err);
    }
  }

  if (isCommunityPage()) {
    setTimeout(function () {
      discoverActivitiesFromDom();
      runCommunityFlow(false).catch(function (err) {
        log("community flow failed", err);
      });
      // Do not wait for sign-in to settle: the activity tasks only need cookies and
      // the registry, so they can run in parallel and still finish on this page.
      setTimeout(function () { runActivityTasks(false); }, 1200);
    }, CFG.communityInitialDelayMs);
  } else if (isActivityPage()) {
    var autoOpened = new URL(location.href).searchParams.get(AUTO_PARAM) === "1";
    rememberActivityUrl(location.href);
    registerActivityFromUrl(location.href);
    discoverActivitiesFromDom();
    installRequestSpy();
    autoRunActivity(autoOpened, false);

    // Only a manually opened activity page runs the tasks: a tab opened by the
    // fallback sign-in path closes itself once sign-in is confirmed.
    if (!autoOpened) {
      setTimeout(function () { runActivityTasks(false); }, 2500);
    }
  } else if (location.hostname === "personal-bus.wps.cn") {
    discoverActivitiesFromDom();
  }

  function registerMenus() {
    if (typeof GM_registerMenuCommand !== "function") return;

    GM_registerMenuCommand("WPS 每日任务: 立即签到", function () {
      GM_setValue(KEY_SUCCESS_DAY, "");
      clearAttempt();
      if (isCommunityPage()) runCommunityFlow(true);
      else autoRunActivity(false, true);
    });

    GM_registerMenuCommand("WPS 每日任务: 打开兜底签到页", function () {
      clearAttempt();
      openFallbackActivity(true);
    });

    GM_registerMenuCommand("WPS 每日任务: 清空今日签到记录", function () {
      GM_setValue(KEY_SUCCESS_DAY, "");
      clearAttempt();
      if (isCommunityPage()) {
        restoreCommunitySignState();
        showTopToast("\u672c\u5730\u7b7e\u5230\u72b6\u6001\u5df2\u6e05\u9664", "progress", 2800);
      } else {
        notify("WPS sign records cleared", "Return to WPS community to run again.");
      }
    });

    GM_registerMenuCommand("WPS 每日任务: 查看上次签到结果", function () {
      var lastPath = GM_getValue(KEY_LAST_PATH, "");
      showTopToast(lastPath || "\u6682\u65e0\u7b7e\u5230\u8bb0\u5f55", "progress", 6500);
    });

    GM_registerMenuCommand("WPS 每日任务: \u7acb\u5373\u6267\u884c\u6d3b\u52a8\u4efb\u52a1\uff08\u6253\u5361/\u62bd\u5956/\u8bd5\u7528\uff09", function () {
      showTopToast("\u6b63\u5728\u6267\u884c\u6d3b\u52a8\u4efb\u52a1", "progress", 2000);
      runActivityTasks(true);
    });

    GM_registerMenuCommand("WPS 每日任务: \u767b\u8bb0\u5f53\u524d\u6d3b\u52a8\u9875", function () {
      var before = activityList().length;
      registerActivityFromUrl(location.href);
      discoverActivitiesFromDom();
      var after = activityList().length;
      var message = after > before
        ? "\u5df2\u767b\u8bb0 " + (after - before) + " \u4e2a\u65b0\u6d3b\u52a8\u9875"
        : isActivityPage() ? "\u672c\u6d3b\u52a8\u9875\u5df2\u5728\u767b\u8bb0\u8868\u4e2d" : "\u672c\u9875\u672a\u53d1\u73b0\u6d3b\u52a8\u9875\u94fe\u63a5";
      showTopToast(message, after > before || isActivityPage() ? "success" : "error", 5000);
    });

    GM_registerMenuCommand("WPS 每日任务: \u67e5\u770b\u5df2\u767b\u8bb0\u6d3b\u52a8", function () {
      var list = activityList();
      if (!list.length) {
        showTopToast("\u6682\u65e0\u5df2\u767b\u8bb0\u6d3b\u52a8\u9875", "progress", 6000);
        return;
      }
      list.forEach(function (item, index) {
        log("#" + (index + 1), item.activity, item.page, item.url);
      });
      showTopToast("\u5df2\u767b\u8bb0 " + list.length + " \u4e2a\u6d3b\u52a8\u9875\uff0c\u8be6\u60c5\u89c1\u63a7\u5236\u53f0", "progress", 6000);
    });

    GM_registerMenuCommand("WPS 每日任务: \u5f00\u542f\u6293\u5305\uff08\u5206\u6790\u4efb\u52a1\u63a5\u53e3\uff09", function () {
      var installed = installRequestSpy();
      showTopToast(installed ? "\u6293\u5305\u5df2\u5f00\u542f\uff0c\u73b0\u5728\u53bb\u70b9\u4e00\u6b21\u300c\u53bb\u5b8c\u6210\u300d" : "\u6293\u5305\u672c\u5df2\u5f00\u542f\uff0c\u76f4\u63a5\u70b9\u300c\u53bb\u5b8c\u6210\u300d\u5373\u53ef", "success", 6000);
    });

    GM_registerMenuCommand("WPS 每日任务: \u5bfc\u51fa\u6293\u5305\u7ed3\u679c", function () {
      var text = spyLogText();
      if (!text) {
        showTopToast("\u8fd8\u6ca1\u6355\u5230\u8bf7\u6c42\uff0c\u5148\u5f00\u6293\u5305\u518d\u53bb\u70b9\u4e00\u6b21\u300c\u53bb\u5b8c\u6210\u300d", "error", 6000);
        return;
      }
      var head = "== WPS \u6293\u5305 " + new Date().toLocaleString() + " ==\n";
      log(head + text);
      showTextPanel("\u6293\u5305\u7ed3\u679c", head + text);
      showTopToast("\u6293\u5305\u7ed3\u679c\u5df2\u5f39\u51fa\uff0c\u6309 Ctrl+C \u590d\u5236", "success", 5000);
    });

    GM_registerMenuCommand("WPS 每日任务: \u626b\u63cf\u4efb\u52a1\u6309\u94ae", function () {
      var text = scanTaskButtons();
      log(text);
      showTextPanel("\u4efb\u52a1\u6309\u94ae\u626b\u63cf", text);
      showTopToast("\u626b\u63cf\u7ed3\u679c\u5df2\u5f39\u51fa\uff0c\u6309 Ctrl+C \u590d\u5236", "success", 5000);
    });

    GM_registerMenuCommand("WPS 每日任务: \u8bca\u65ad\u6d3b\u52a8\u4efb\u52a1\uff08\u53d1\u7ed9 AI \u770b\uff09", function () {
      showTopToast("\u6b63\u5728\u8bca\u65ad\u6d3b\u52a8\u9875", "progress", 2000);
      diagnoseActivities().catch(function (err) {
        log("diagnose failed", err);
        showTopToast("\u8bca\u65ad\u5931\u8d25\uff1a" + (err && err.message || err), "error", 7000);
      });
    });

    GM_registerMenuCommand("WPS 每日任务: \u79fb\u9664\u5f53\u524d\u6d3b\u52a8\u9875\u767b\u8bb0", function () {
      var parsed = parseActivityUrl(location.href);
      if (!parsed) {
        showTopToast("\u5f53\u524d\u9875\u4e0d\u662f\u6d3b\u52a8\u9875", "error", 4000);
        return;
      }
      var registry = loadRegistry();
      var key = registryKey(parsed.activity, parsed.page);
      if (!registry[key]) {
        showTopToast("\u8be5\u6d3b\u52a8\u9875\u672a\u767b\u8bb0", "progress", 4000);
        return;
      }
      delete registry[key];
      saveRegistry(registry);
      renderBoard();
      showTopToast("\u5df2\u79fb\u9664\u767b\u8bb0\uff1a" + parsed.page, "success", 4000);
    });

    GM_registerMenuCommand("WPS 每日任务: \u5141\u8bb8/\u7981\u6b62 \u79ef\u5206\u573a\u81ea\u52a8\u62bd\u5956", function () {
      var allowed = GM_getValue(KEY_ALLOW_INTEGRAL, "") === "1";
      GM_setValue(KEY_ALLOW_INTEGRAL, allowed ? "" : "1");
      showTopToast(allowed ? "\u5df2\u7981\u6b62\u79ef\u5206\u573a\u81ea\u52a8\u62bd\u5956" : "\u5df2\u5141\u8bb8\u79ef\u5206\u573a\u81ea\u52a8\u62bd\u5956\uff08\u4f1a\u6d88\u8017\u79ef\u5206\uff09", "progress", 4200);
    });

    GM_registerMenuCommand("WPS 每日任务: \u663e\u793a/\u9690\u85cf\u72b6\u6001\u770b\u677f", function () {
      var hidden = GM_getValue(KEY_PANEL_HIDDEN, "") === "1";
      GM_setValue(KEY_PANEL_HIDDEN, hidden ? "" : "1");
      renderBoard();
      showTopToast(hidden ? "\u770b\u677f\u5df2\u663e\u793a" : "\u770b\u677f\u5df2\u9690\u85cf", "progress", 2600);
    });

    GM_registerMenuCommand("WPS 每日任务: \u6e05\u7a7a\u6d3b\u52a8\u767b\u8bb0\u4e0e\u4efb\u52a1\u72b6\u6001", function () {
      GM_setValue(KEY_ACT_REGISTRY, "");
      GM_setValue(KEY_TASK_STATE, "");
      GM_setValue(KEY_BOARD, "");
      renderBoard();
      showTopToast("\u5df2\u6e05\u7a7a\u6d3b\u52a8\u767b\u8bb0\u4e0e\u4efb\u52a1\u72b6\u6001", "success", 3200);
    });

    GM_registerMenuCommand("WPS 每日任务: \u4e3a\u4ec0\u4e48\u6ca1\u8dd1\uff08\u542f\u52a8\u81ea\u8bca\uff09", function () {
      showTextPanel("\u542f\u52a8\u81ea\u8bca", buildStartupDiagnosis());
    });

    GM_registerMenuCommand("WPS 每日任务: \u67e5\u770b\u4efb\u52a1\u4e2d\u5fc3\u7ec4\u4ef6\uff08\u590d\u5236\u7ed9 AI\uff09", function () {
      var stored = GM_getValue(KEY_TC_COMP, "");
      if (!stored) {
        showTopToast("\u8fd8\u6ca1\u6709\u8bb0\u5f55\uff0c\u5148\u6267\u884c\u4e00\u6b21\u6d3b\u52a8\u4efb\u52a1", "progress", 5000);
        return;
      }
      var parsed = {};
      try {
        parsed = JSON.parse(stored);
      } catch (_err) {
        parsed = { comp: stored };
      }
      var comp = parsed.comp || {};
      var slim = {};
      Object.keys(comp).forEach(function (key) {
        if (key === "global_info" || key === "style_form_data") return;
        slim[key] = comp[key];
      });
      showTextPanel("\u4efb\u52a1\u4e2d\u5fc3\u7ec4\u4ef6",
        "\u6293\u53d6\u65f6\u95f4\uff1a" + new Date(parsed.at || 0).toLocaleString() + "\n" +
        "\u6765\u6e90\uff1a" + (parsed.target || "") + "\n\n" +
        JSON.stringify(slim, null, 1));
    });

    GM_registerMenuCommand("WPS 每日任务: \u67e5\u770b\u4efb\u52a1\u4e2d\u5fc3\u8fd4\u56de\uff08\u590d\u5236\u7ed9 AI\uff09", function () {
      var stored = GM_getValue(KEY_TC_RAW, "");
      if (!stored) {
        showTopToast("\u8fd8\u6ca1\u6709\u8bb0\u5f55\uff0c\u5148\u6267\u884c\u4e00\u6b21\u6d3b\u52a8\u4efb\u52a1", "progress", 5000);
        return;
      }
      var parsed = {};
      try {
        parsed = JSON.parse(stored);
      } catch (_err) {
        parsed = { raw: stored };
      }
      showTextPanel("\u4efb\u52a1\u4e2d\u5fc3\u8fd4\u56de",
        "\u6293\u53d6\u65f6\u95f4\uff1a" + new Date(parsed.at || 0).toLocaleString() + "\n" +
        "\u76ee\u6807\uff1a" + (parsed.target || "") + "\n\n" + (parsed.raw || ""));
    });

    GM_registerMenuCommand("WPS 每日任务: \u68c0\u6d4b\u9759\u9ed8\u7b7e\u5230\u51c6\u5907\u6b65\u9aa4", async function () {
      showTopToast("\u6b63\u5728\u68c0\u67e5\u9759\u9ed8\u7b7e\u5230\u51c6\u5907\u6b65\u9aa4", "progress", 1800);
      var stat = await queryUserStat();
      var result = await trySilentSignIn(stat.data, true);
      var message = result.success ? "\u9759\u9ed8\u7b7e\u5230\u51c6\u5907\u6b65\u9aa4\u5df2\u901a\u8fc7\uff08\u672a\u53d1\u8d77\u7b7e\u5230\uff09" : silentFailureLabel(result.code);
      if (result.code === "rsa_encrypt") message += "\uff1a" + rsaErrorDetail(result.reason);
      showTopToast(message, result.success ? "success" : "error", 8000);
    });
  }

  async function runCommunityFlow(force) {
    var day = todayKey();
    var linkPromise = waitForCommunitySignLink();

    if (!force && GM_getValue(KEY_SUCCESS_DAY, "") === day) {
      setCommunitySignedState(await linkPromise);
      log("sign-in was already confirmed today");
      setTaskStatus("sign", "ok", "\u4eca\u65e5\u5df2\u7b7e\u5230");
      return;
    }

    var lastAttemptDay = GM_getValue(KEY_ATTEMPT_DAY, "");
    var lastAttemptTime = Number(GM_getValue(KEY_ATTEMPT_TIME, 0)) || 0;
    if (!force && lastAttemptDay === day && Date.now() - lastAttemptTime < CFG.attemptCooldownMs) {
      log("skip duplicate attempt during cooldown");
      if (!loadBoard().items.sign || loadBoard().items.sign.status !== "ok") {
        setTaskStatus("sign", "skip", "\u8ddd\u4e0a\u6b21\u5c1d\u8bd5\u4e0d\u8db3 5 \u5206\u949f\uff0c\u672c\u6b21\u8df3\u8fc7");
      }
      return;
    }

    markAttempt(day);
    setTaskStatus("sign", "running", "");
    var statResult = await queryUserStat();
    if (statResult.signed === true) {
      GM_setValue(KEY_LAST_PATH, "\u670d\u52a1\u5668\u663e\u793a\u4eca\u65e5\u5df2\u7b7e\uff0c\u672a\u53d1\u8d77\u7b7e\u5230");
      confirmCommunitySuccess(await linkPromise, "\u4eca\u65e5\u5df2\u7b7e\u5230");
      setTaskStatus("sign", "ok", "\u670d\u52a1\u5668\u663e\u793a\u4eca\u65e5\u5df2\u7b7e");
      return;
    }

    var silentResult = await trySilentSignIn(statResult.data);
    if (silentResult.success) {
      var verification = await queryUserStat();
      if (verification.signed === false) {
        GM_setValue(KEY_LAST_PATH, "\u517c\u5bb9\u6a21\u5f0f\uff1a\u9759\u9ed8\u8bf7\u6c42\u6210\u529f\uff0c\u4f46\u72b6\u6001\u672a\u786e\u8ba4");
        log("server accepted sign-in, but user_stat did not confirm it; use fallback");
        setTaskStatus("sign", "running", "\u9759\u9ed8\u8bf7\u6c42\u5df2\u53d1\u51fa\uff0c\u72b6\u6001\u672a\u786e\u8ba4\uff0c\u8f6c\u515c\u5e95");
      } else {
        GM_setValue(KEY_LAST_PATH, "\u9759\u9ed8\u7b7e\u5230\u6210\u529f");
        confirmCommunitySuccess(await linkPromise, "\u4eca\u65e5\u7b7e\u5230\u6210\u529f");
        setTaskStatus("sign", "ok", "\u9759\u9ed8\u7b7e\u5230\u6210\u529f");
        return;
      }
    } else {
      GM_setValue(KEY_LAST_PATH, silentFailureLabel(silentResult.code));
      log("silent sign-in unavailable", silentResult.reason || "unknown reason");
      setTaskStatus("sign", "running", "\u9759\u9ed8\u7b7e\u5230\u4e0d\u53ef\u7528\uff0c\u8f6c\u515c\u5e95\u9875");
    }

    openFallbackActivity(false, await linkPromise);
  }

  function silentFailureLabel(code) {
    var reasons = {
      browser_api: "\u6d4f\u89c8\u5668\u52a0\u5bc6\u6216\u7f51\u7edc\u63a5\u53e3\u4e0d\u53ef\u7528",
      uid: "\u672a\u627e\u5230 WPS uid Cookie",
      uid_read: "\u8bfb\u53d6 WPS uid Cookie \u65f6\u51fa\u9519",
      key_request: "\u83b7\u53d6 WPS \u52a0\u5bc6\u516c\u94a5\u7684\u7f51\u7edc\u8bf7\u6c42\u5931\u8d25",
      key: "\u672a\u83b7\u53d6\u5230 WPS \u52a0\u5bc6\u516c\u94a5",
      key_decode: "WPS \u52a0\u5bc6\u516c\u94a5\u683c\u5f0f\u4e0d\u53ef\u8bc6\u522b",
      aes_encrypt: "AES \u52a0\u5bc6\u5931\u8d25",
      rsa_encrypt: "RSA \u52a0\u5bc6\u5931\u8d25",
      sign_request: "WPS \u7b7e\u5230\u63a5\u53e3\u8bf7\u6c42\u5931\u8d25",
      sign: "WPS \u7b7e\u5230\u63a5\u53e3\u62d2\u7edd\u8bf7\u6c42",
      error: "\u9759\u9ed8\u7b7e\u5230\u8fc7\u7a0b\u51fa\u9519"
    };
    return "\u517c\u5bb9\u6a21\u5f0f\uff1a" + (reasons[code] || "\u539f\u56e0\u672a\u77e5");
  }

  function rsaErrorDetail(reason) {
    var text = String(reason || "");
    if (/invalid RSA public key|invalid RSA public key body|invalid RSA public key wrapper|invalid RSA key integers|truncated RSA public key/i.test(text)) return "\u516c\u94a5\u7ed3\u6784\u65e0\u6cd5\u89e3\u6790";
    if (/invalid character|base64|decode/i.test(text)) return "\u516c\u94a5 Base64 \u89e3\u7801\u5931\u8d25";
    if (/RSA key is too short|invalid RSA key size/i.test(text)) return "\u516c\u94a5\u957f\u5ea6\u4e0d\u7b26\u5408\u8981\u6c42";
    return "\u5176\u4ed6\u52a0\u5bc6\u9519\u8bef";
  }

  function confirmCommunitySuccess(link, message) {
    GM_setValue(KEY_SUCCESS_DAY, todayKey());
    clearAttempt();
    setCommunitySignedState(link);
    showTopToast(message, "success", CFG.successToastMs);
    log("sign-in confirmed", message);
  }

  function setCommunitySignedState(link) {
    communitySignedStateActive = true;
    var target = link || findCommunitySignLink();
    if (target) decorateSignedLink(target);

    if (!communityStateObserver && document.documentElement && typeof MutationObserver === "function") {
      communityStateObserver = new MutationObserver(function () {
        if (!communitySignedStateActive) return;
        var current = findCommunitySignLink(true);
        if (current) decorateSignedLink(current);
      });
      communityStateObserver.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  function decorateSignedLink(link) {
    if (!link || link.dataset.wpsAutoSigned === "1") return;
    communityOriginalStates.set(link, {
      html: link.innerHTML,
      title: link.getAttribute("title"),
      ariaLabel: link.getAttribute("aria-label")
    });
    link.dataset.wpsAutoSigned = "1";
    link.textContent = "\u5df2\u7b7e";
    link.title = "\u4eca\u65e5\u5df2\u7b7e\u5230";
    link.setAttribute("aria-label", "\u4eca\u65e5\u5df2\u7b7e\u5230");
  }

  function restoreCommunitySignState() {
    communitySignedStateActive = false;
    if (communityStateObserver) {
      communityStateObserver.disconnect();
      communityStateObserver = null;
    }

    var links = Array.prototype.slice.call(document.querySelectorAll("[data-wps-auto-signed='1']"));
    links.forEach(function (link) {
      var original = communityOriginalStates.get(link);
      if (original) {
        link.innerHTML = original.html;
        restoreAttribute(link, "title", original.title);
        restoreAttribute(link, "aria-label", original.ariaLabel);
        communityOriginalStates.delete(link);
      } else {
        link.textContent = "\u7b7e\u5230";
        link.removeAttribute("title");
        link.removeAttribute("aria-label");
      }
      delete link.dataset.wpsAutoSigned;
    });
  }

  function restoreAttribute(element, name, value) {
    if (value == null) element.removeAttribute(name);
    else element.setAttribute(name, value);
  }

  async function trySilentSignIn(statData, dryRun) {
    if (typeof GM_xmlhttpRequest !== "function" || !window.crypto || !window.crypto.subtle || typeof BigInt !== "function") {
      return { success: false, code: "browser_api", reason: "required browser APIs are unavailable" };
    }

    var stage = "uid_read";
    try {
      var uid = extractUid(statData) || await getUidCookie();
      if (!uid) return { success: false, code: "uid", reason: "WPS uid cookie is unavailable" };

      stage = "key_request";
      var keyResponse = await requestJson({ method: "GET", url: CFG.encryptKeyUrl });
      if (!responseIsOk(keyResponse) || !keyResponse.data) {
        return { success: false, code: "key", reason: "could not obtain the WPS encryption key" };
      }

      stage = "key_decode";
      var publicKeyPem = decodePublicKey(keyResponse.data);
      var aesKey = generateAesKey();
      var plain = "{\"user_id\":" + uid + ",\"platform\":64}";
      stage = "aes_encrypt";
      var extra = await aesCbcEncryptToBase64(plain, aesKey);
      stage = "rsa_encrypt";
      var token = await rsaPkcs1EncryptToBase64(aesKey, publicKeyPem);
      if (dryRun) return { success: true, code: "prepared" };

      stage = "sign_request";
      var signResponse = await requestJson({
        method: "POST",
        url: CFG.signInUrl,
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json, text/plain, */*",
          "token": token
        },
        data: JSON.stringify({
          encrypt: true,
          extra: extra,
          pay_origin: "pc_ucs_rwzx_sign"
        })
      });

      if (responseIsOk(signResponse) || RE_ALREADY_SIGNED_RESPONSE.test(String(signResponse && signResponse.msg || ""))) {
        return { success: true, response: signResponse };
      }
      return { success: false, code: "sign", reason: String(signResponse && signResponse.msg || "sign-in endpoint rejected the request") };
    } catch (err) {
      log("silent sign-in error at " + stage, err);
      return { success: false, code: stage, reason: err && err.message || String(err) };
    }
  }

  async function queryUserStat() {
    if (typeof GM_xmlhttpRequest !== "function") return { signed: null, data: null };
    try {
      var response = await requestJson({ method: "GET", url: CFG.userStatUrl });
      if (!responseIsOk(response)) {
        return { signed: null, data: response };
      }
      return { signed: detectSignedStatus(response), data: response };
    } catch (err) {
      log("user_stat request failed", err);
      return { signed: null, data: null };
    }
  }

  function detectSignedStatus(response) {
    var message = String(response && response.msg || "");
    if (RE_ALREADY_SIGNED_RESPONSE.test(message)) return true;

    var found = findNamedStatus(response && response.data != null ? response.data : response);
    return found;
  }

  function findNamedStatus(value) {
    if (!value || typeof value !== "object") return null;
    var keys = Object.keys(value);
    for (var i = 0; i < keys.length; i += 1) {
      var key = keys[i];
      var normalized = key.toLowerCase().replace(/[^a-z]/g, "");
      if (/^(?:signed|issigned|hassigned|hassign|issign|todaysign|todaysigned|signinstatus)$/.test(normalized)) {
        var parsed = parseStatusValue(value[key]);
        if (parsed !== null) return parsed;
      }
    }
    for (var j = 0; j < keys.length; j += 1) {
      var nested = findNamedStatus(value[keys[j]]);
      if (nested !== null) return nested;
    }
    return null;
  }

  function parseStatusValue(value) {
    if (value === true || value === 1) return true;
    if (value === false || value === 0) return false;
    var text = String(value == null ? "" : value).toLowerCase().trim();
    if (/^(?:true|1|signed|done|finished|success|has sign)$/.test(text)) return true;
    if (/^(?:false|0|unsigned|not signed|none|pending)$/.test(text)) return false;
    return null;
  }

  function extractUid(value) {
    if (!value || typeof value !== "object") return "";
    var keys = Object.keys(value);
    for (var i = 0; i < keys.length; i += 1) {
      if (/^(?:uid|user_id|userId)$/.test(keys[i]) && /^\d+$/.test(String(value[keys[i]]))) {
        return String(value[keys[i]]);
      }
    }
    for (var j = 0; j < keys.length; j += 1) {
      var nested = extractUid(value[keys[j]]);
      if (nested) return nested;
    }
    return "";
  }

  async function getUidCookie() {
    var readable = document.cookie.match(/(?:^|;\s*)uid=(\d+)/);
    if (readable) return readable[1];

    if (typeof GM_cookie === "undefined" || typeof GM_cookie.list !== "function") {
      log("GM_cookie API is unavailable");
      return "";
    }

    var urls = ["https://personal-bus.wps.cn/", CFG.fallbackActivityUrl];
    for (var i = 0; i < urls.length; i += 1) {
      var result = await listUidCookies(urls[i]);
      if (result.error) {
        log("GM_cookie.list failed for " + new URL(urls[i]).hostname, result.error);
        continue;
      }
      var uidCookie = result.cookies.find(function (cookie) {
        return cookie && cookie.name === "uid" && /^\d+$/.test(String(cookie.value || ""));
      });
      if (uidCookie) return String(uidCookie.value);
    }
    log("uid cookie was not found for WPS sign-in domains");
    return "";
  }

  function listUidCookies(url) {
    return new Promise(function (resolve) {
      GM_cookie.list({
        url: url,
        name: "uid",
        partitionKey: {}
      }, function (cookies, error) {
        resolve({
          cookies: Array.isArray(cookies) ? cookies : [],
          error: error || ""
        });
      });
    });
  }

  function requestJson(options) {
    return new Promise(function (resolve, reject) {
      var headers = Object.assign({
        "Accept": "application/json, text/plain, */*",
        "Origin": "https://personal-act.wps.cn",
        "Referer": "https://personal-act.wps.cn/"
      }, options.headers || {});
      GM_xmlhttpRequest({
        method: options.method || "GET",
        url: options.url,
        headers: headers,
        data: options.data,
        timeout: CFG.requestTimeoutMs,
        anonymous: false,
        onload: function (response) {
          if (response.status < 200 || response.status >= 300) {
            reject(new Error("HTTP " + response.status));
            return;
          }
          try {
            resolve(JSON.parse(response.responseText));
          } catch (_err) {
            reject(new Error("WPS returned a non-JSON response"));
          }
        },
        onerror: function () {
          reject(new Error("network request failed"));
        },
        ontimeout: function () {
          reject(new Error("network request timed out"));
        }
      });
    });
  }

  function responseIsOk(response) {
    return !!response && (response.result === "ok" || response.code === 1000000 || response.code === 0);
  }

  function generateAesKey() {
    var chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    var random = new Uint8Array(22);
    window.crypto.getRandomValues(random);
    var prefix = "";
    for (var i = 0; i < random.length; i += 1) prefix += chars[random[i] % chars.length];
    return prefix + String(Math.floor(Date.now() / 1000));
  }

  async function aesCbcEncryptToBase64(plainText, aesKey) {
    var encoder = new TextEncoder();
    var keyBytes = encoder.encode(aesKey);
    var iv = encoder.encode(aesKey.slice(0, 16));
    var key = await window.crypto.subtle.importKey("raw", keyBytes, { name: "AES-CBC" }, false, ["encrypt"]);
    var encrypted = await window.crypto.subtle.encrypt({ name: "AES-CBC", iv: iv }, key, encoder.encode(plainText));
    return bytesToBase64(new Uint8Array(encrypted));
  }

  function decodePublicKey(encoded) {
    var text = String(encoded || "").trim();
    if (/BEGIN (?:RSA )?PUBLIC KEY/.test(text)) return text;
    return window.atob(text);
  }

  async function rsaPkcs1EncryptToBase64(plainText, publicKeyPem) {
    var publicKey = parseRsaPublicKey(pemToBytes(publicKeyPem));
    var modulusBytes = publicKey.modulus;
    var exponentBytes = publicKey.exponent;
    var messageBytes = new TextEncoder().encode(plainText);
    var padded = pkcs1v15Pad(messageBytes, modulusBytes.length);
    var encryptedNumber = modPow(bytesToBigInt(padded), bytesToBigInt(exponentBytes), bytesToBigInt(modulusBytes));
    return bytesToBase64(bigIntToFixedBytes(encryptedNumber, modulusBytes.length));
  }

  function parseRsaPublicKey(der) {
    var root = readDerElement(der, 0);
    if (root.tag !== 0x30 || root.next !== der.length) throw new Error("invalid RSA public key");

    var first = readDerElement(der, root.start);
    if (first.tag === 0x30) {
      var bitString = readDerElement(der, first.next);
      if (bitString.tag !== 0x03 || bitString.next !== root.end || der[bitString.start] !== 0) {
        throw new Error("invalid RSA public key wrapper");
      }
      der = der.slice(bitString.start + 1, bitString.end);
      root = readDerElement(der, 0);
      if (root.tag !== 0x30 || root.next !== der.length) throw new Error("invalid RSA public key body");
    }

    var modulusElement = readDerElement(der, root.start);
    var exponentElement = readDerElement(der, modulusElement.next);
    if (modulusElement.tag !== 0x02 || exponentElement.tag !== 0x02 || exponentElement.next !== root.end) {
      throw new Error("invalid RSA key integers");
    }
    var modulus = der.slice(modulusElement.start + (der[modulusElement.start] === 0 ? 1 : 0), modulusElement.end);
    var exponent = der.slice(exponentElement.start + (der[exponentElement.start] === 0 ? 1 : 0), exponentElement.end);
    if (!modulus.length || !exponent.length || bytesToBigInt(exponent) <= 1n) {
      throw new Error("invalid RSA key size or exponent");
    }
    return { modulus: modulus, exponent: exponent };
  }

  function readDerElement(bytes, offset) {
    if (offset + 2 > bytes.length) throw new Error("truncated RSA public key");
    var tag = bytes[offset];
    var length = bytes[offset + 1];
    var start = offset + 2;
    if (length & 0x80) {
      var count = length & 0x7f;
      if (!count || count > 4 || start + count > bytes.length) throw new Error("invalid RSA key length");
      length = 0;
      for (var i = 0; i < count; i += 1) length = length * 256 + bytes[start + i];
      start += count;
    }
    var end = start + length;
    if (end > bytes.length) throw new Error("truncated RSA public key");
    return { tag: tag, start: start, end: end, next: end };
  }

  function pkcs1v15Pad(message, size) {
    var paddingLength = size - message.length - 3;
    if (paddingLength < 8) throw new Error("RSA key is too short for the payload");
    var output = new Uint8Array(size);
    output[0] = 0;
    output[1] = 2;
    var random = new Uint8Array(paddingLength);
    window.crypto.getRandomValues(random);
    for (var i = 0; i < random.length; i += 1) {
      while (random[i] === 0) {
        var replacement = new Uint8Array(1);
        window.crypto.getRandomValues(replacement);
        random[i] = replacement[0];
      }
      output[2 + i] = random[i];
    }
    output[2 + paddingLength] = 0;
    output.set(message, 3 + paddingLength);
    return output;
  }

  function modPow(base, exponent, modulus) {
    var result = 1n;
    base %= modulus;
    while (exponent > 0n) {
      if (exponent & 1n) result = result * base % modulus;
      exponent >>= 1n;
      base = base * base % modulus;
    }
    return result;
  }

  function bytesToBigInt(bytes) {
    var hex = "";
    for (var i = 0; i < bytes.length; i += 1) hex += bytes[i].toString(16).padStart(2, "0");
    return BigInt("0x" + (hex || "0"));
  }

  function bigIntToFixedBytes(value, size) {
    var hex = value.toString(16).padStart(size * 2, "0");
    if (hex.length > size * 2) throw new Error("RSA result exceeds modulus size");
    var output = new Uint8Array(size);
    for (var i = 0; i < size; i += 1) output[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    return output;
  }

  function pemToBytes(pem) {
    var text = String(pem);
    if (/-----BEGIN (?:RSA )?PUBLIC KEY-----/.test(text)) {
      return base64ToBytes(text.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, ""));
    }
    if (/^[A-Za-z0-9+/=\s]+$/.test(text)) return base64ToBytes(text.replace(/\s+/g, ""));
    var bytes = new Uint8Array(text.length);
    for (var i = 0; i < text.length; i += 1) {
      var code = text.charCodeAt(i);
      if (code > 255) throw new Error("invalid RSA public key bytes");
      bytes[i] = code;
    }
    return bytes;
  }

  function base64ToBytes(value) {
    var binary = window.atob(value);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function bytesToBase64(bytes) {
    var binary = "";
    for (var i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return window.btoa(binary);
  }

  /* ==================== Floating status board (bottom-right) ==================== */

  function boardTaskDefs() {
    return [
      { key: "sign", label: "\u6bcf\u65e5\u7b7e\u5230" },
      { key: "fragment", label: "\u6253\u5361\u9886\u4f1a\u5458" },
      { key: "lottery", label: "\u5929\u5929\u62bd\u5956" },
      { key: "trial", label: "\u4f1a\u5458\u8bd5\u7528" },
      { key: "taskcenter", label: "\u4efb\u52a1\u5956\u52b1" }
    ];
  }

  function loadBoard() {
    try {
      var parsed = JSON.parse(GM_getValue(KEY_BOARD, "") || "{}");
      if (parsed && typeof parsed === "object" && parsed.items) return parsed;
    } catch (_err) {
      // Ignore malformed board data.
    }
    return { day: "", items: {} };
  }

  function saveBoard(board) {
    try {
      GM_setValue(KEY_BOARD, JSON.stringify(board));
    } catch (_err) {
      log("board save failed", _err);
    }
  }

  function boardPendingCount() {
    var board = loadBoard();
    if (board.day !== todayKey()) return 0;
    var defs = boardTaskDefs();
    var count = 0;
    for (var i = 0; i < defs.length; i += 1) {
      var record = (board.items || {})[defs[i].key] || {};
      var status = record.status || "pending";
      if (status !== "ok" && status !== "skip" && status !== "fail") count += 1;
    }
    return count;
  }

  function boardLabel(key) {
    var defs = boardTaskDefs();
    for (var i = 0; i < defs.length; i += 1) {
      if (defs[i].key === key) return defs[i].label;
    }
    return key;
  }

  function setTaskStatus(key, status, message) {
    var board = loadBoard();
    var day = todayKey();
    if (board.day !== day) board = { day: day, items: {} };
    board.items[key] = {
      label: boardLabel(key),
      status: status,
      msg: String(message || ""),
      at: Date.now()
    };
    saveBoard(board);
    renderBoard();
  }

  function boardStatusMeta(status) {
    if (status === "ok") return { text: "\u5b8c\u6210", color: "#067647", dot: "#17b26a" };
    if (status === "fail") return { text: "\u5931\u8d25", color: "#b42318", dot: "#f04438" };
    if (status === "running") return { text: "\u6267\u884c\u4e2d", color: "#175cd3", dot: "#2e90fa" };
    if (status === "skip") return { text: "\u8df3\u8fc7", color: "#667085", dot: "#98a2b3" };
    return { text: "\u5f85\u6267\u884c", color: "#98a2b3", dot: "#d0d5dd" };
  }

  function boardElement(tag, styles, text) {
    var node = document.createElement(tag);
    if (styles) Object.assign(node.style, styles);
    if (text != null) node.textContent = text;
    return node;
  }

  function clockText(timestamp) {
    if (!timestamp) return "";
    var date = new Date(timestamp);
    return String(date.getHours()).padStart(2, "0") + ":" + String(date.getMinutes()).padStart(2, "0");
  }

  function renderBoard() {
    if (typeof document === "undefined" || !document.documentElement) return;

    var existing = document.getElementById(PANEL_ID);
    if (GM_getValue(KEY_PANEL_HIDDEN, "") === "1") {
      if (existing) existing.remove();
      return;
    }

    var board = loadBoard();
    if (board.day !== todayKey()) board = { day: todayKey(), items: {} };

    var doneCount = 0;
    var failCount = 0;
    var runningCount = 0;
    var skipCount = 0;
    var latest = 0;
    var rows = boardTaskDefs().map(function (task) {
      var record = board.items[task.key] || {};
      var status = record.status || "pending";
      if (status === "ok") doneCount += 1;
      if (status === "skip") skipCount += 1;
      if (status === "fail") failCount += 1;
      if (status === "running") runningCount += 1;
      if (record.at > latest) latest = record.at;
      return { key: task.key, label: task.label, status: status, msg: record.msg || "" };
    });

    var collapsed = GM_getValue(KEY_PANEL_COLLAPSED, "") === "1";
    var host = existing || document.createElement("div");
    host.id = PANEL_ID;
    Object.assign(host.style, {
      position: "fixed",
      right: "16px",
      bottom: "16px",
      zIndex: "2147483646",
      width: collapsed ? "auto" : "238px",
      boxSizing: "border-box",
      background: "#ffffff",
      border: "1px solid " + (failCount ? "#f4b8b2" : "#e4e7ec"),
      borderRadius: "10px",
      boxShadow: "0 8px 24px rgba(16, 24, 40, 0.14)",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif",
      fontSize: "12px",
      lineHeight: "18px",
      color: "#344054",
      overflow: "hidden",
      userSelect: "none"
    });
    if (!existing) document.documentElement.appendChild(host);
    while (host.firstChild) host.removeChild(host.firstChild);

    var headline = failCount
      ? "WPS \u6bcf\u65e5\u4efb\u52a1 \u00b7 " + failCount + " \u9879\u5931\u8d25"
      : runningCount
        ? "WPS \u6bcf\u65e5\u4efb\u52a1 \u00b7 \u6267\u884c\u4e2d"
        : skipCount && doneCount + skipCount === rows.length
          ? "WPS \u6bcf\u65e5\u4efb\u52a1 \u00b7 " + doneCount + " \u5b8c\u6210 \u00b7 " + skipCount + " \u8df3\u8fc7"
          : "WPS \u6bcf\u65e5\u4efb\u52a1 " + doneCount + "/" + rows.length;

    var head = boardElement("div", {
      display: "flex",
      alignItems: "center",
      gap: "6px",
      padding: "7px 10px",
      cursor: "pointer",
      background: failCount ? "#fff7f6" : "#f9fafb",
      borderBottom: collapsed ? "0" : "1px solid #eef0f3",
      fontWeight: "600",
      color: failCount ? "#b42318" : "#344054"
    });
    head.title = collapsed ? "\u5c55\u5f00\u770b\u677f" : "\u6536\u8d77\u770b\u677f";

    var headDotColor = failCount ? "#f04438" : runningCount ? "#2e90fa" : doneCount === rows.length ? "#17b26a" : "#d0d5dd";
    head.appendChild(boardElement("span", {
      width: "7px", height: "7px", borderRadius: "50%",
      background: headDotColor, flex: "0 0 auto"
    }));
    head.appendChild(boardElement("span", { flex: "1 1 auto", whiteSpace: "nowrap" }, headline));
    head.appendChild(boardElement("span", { color: "#98a2b3", fontSize: "11px" }, collapsed ? "+" : "\u2212"));
    head.addEventListener("click", function () {
      GM_setValue(KEY_PANEL_COLLAPSED, collapsed ? "" : "1");
      renderBoard();
    });
    host.appendChild(head);

    if (!collapsed) {
      var skipMessages = {};
      rows.forEach(function (row) {
        if (row.status === "skip" && row.msg) skipMessages[row.msg] = true;
      });
      var uniqueSkip = Object.keys(skipMessages);
      var mergedSkipMessage = uniqueSkip.length === 1 ? uniqueSkip[0] : "";

      var body = boardElement("div", { padding: "6px 10px 8px" });
      rows.forEach(function (row) {
        var meta = boardStatusMeta(row.status);
        var line = boardElement("div", {
          display: "flex",
          alignItems: "baseline",
          gap: "6px",
          padding: "3px 0"
        });
        line.appendChild(boardElement("span", {
          width: "6px", height: "6px", borderRadius: "50%",
          background: meta.dot, flex: "0 0 auto", position: "relative", top: "-1px"
        }));
        line.appendChild(boardElement("span", { flex: "1 1 auto", color: "#475467" }, row.label));
        line.appendChild(boardElement("span", { color: meta.color, fontWeight: "600", flex: "0 0 auto" }, meta.text));
        body.appendChild(line);

        if (row.status === "ok" && row.msg && !/^\u4eca\u65e5\u5df2\u5b8c\u6210$/.test(row.msg)) {
          var okLine = boardElement("div", {
            color: "#8a94a6",
            fontSize: "10px",
            lineHeight: "14px",
            paddingLeft: "12px",
            wordBreak: "break-word",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis"
          }, row.msg);
          okLine.title = row.msg;
          body.appendChild(okLine);
        } else if (row.status === "fail" && row.msg) {
          var errorLine = boardElement("div", {
            color: "#b42318",
            fontSize: "11px",
            lineHeight: "15px",
            paddingLeft: "12px",
            marginBottom: "2px",
            wordBreak: "break-word",
            maxHeight: "30px",
            overflow: "hidden"
          }, row.msg);
          errorLine.title = row.msg;
          body.appendChild(errorLine);
        } else if (row.status === "skip" && row.msg && !mergedSkipMessage) {
          var skipLine = boardElement("div", {
            color: "#8a94a6",
            fontSize: "11px",
            lineHeight: "15px",
            paddingLeft: "12px",
            marginBottom: "2px",
            wordBreak: "break-word",
            maxHeight: "30px",
            overflow: "hidden"
          }, row.msg);
          skipLine.title = row.msg;
          body.appendChild(skipLine);
        }
      });

      if (mergedSkipMessage) {
        var mergedLine = boardElement("div", {
          marginTop: "3px",
          paddingLeft: "12px",
          color: "#8a94a6",
          fontSize: "11px",
          lineHeight: "15px",
          wordBreak: "break-word",
          maxHeight: "46px",
          overflow: "hidden"
        }, "\u8df3\u8fc7\u539f\u56e0\uff1a" + mergedSkipMessage);
        mergedLine.title = mergedSkipMessage;
        body.appendChild(mergedLine);
      }

      var registryInfo = activityCapabilityMap();
      var regRow = boardElement("div", {
        marginTop: "5px",
        paddingTop: "5px",
        borderTop: "1px solid #f2f4f7",
        display: "flex",
        alignItems: "center",
        gap: "6px",
        fontSize: "11px",
        lineHeight: "16px",
        color: "#8a94a6"
      });
      regRow.appendChild(boardElement("span", {
        flex: "1 1 auto",
        color: registryInfo.pageCount ? "#8a94a6" : "#b54708"
      }, registryInfo.pageCount
        ? "\u5df2\u767b\u8bb0 " + registryInfo.pageCount + " \u4e2a\u6d3b\u52a8\u9875"
        : "\u5c1a\u672a\u767b\u8bb0\u6d3b\u52a8\u9875"));
      if (latest) regRow.appendChild(boardElement("span", { color: "#98a2b3" }, clockText(latest)));
      regRow.title = registryInfo.keys.length ? registryInfo.keys.join("\n") : "\u5c1a\u672a\u767b\u8bb0\u4efb\u4f55\u6d3b\u52a8\u9875";
      body.appendChild(regRow);

      var runInfo = loadRunInfo();
      var runText = "";
      if (runInfo.phase === "scanning" && runInfo.startedAt) {
        runText = "\u6b63\u5728\u6267\u884c\u4e2d\u2026 \u5f00\u59cb\u4e8e " + clockText(runInfo.startedAt);
      } else if (runInfo.phase === "skipped-complete" && runInfo.startedAt) {
        runText = "\u4eca\u65e5\u5df2\u5b8c\u6210\uff0c" + clockText(runInfo.startedAt) + " \u8df3\u8fc7\u6267\u884c";
      } else if (runInfo.phase === "done" && runInfo.finishedAt) {
        runText = "\u4e0a\u6b21\u8fd0\u884c " + clockText(runInfo.finishedAt) +
          " \u00b7 " + (runInfo.pages || 0) + " \u9875" +
          " \u00b7 \u6210 " + (runInfo.ok || 0) +
          " \u8df3 " + (runInfo.skip || 0) +
          (runInfo.fail ? " \u8d25 " + runInfo.fail : "");
      }
      if (runText) {
        var runRow = boardElement("div", {
          marginTop: "2px",
          fontSize: "11px",
          lineHeight: "15px",
          color: "#98a2b3",
          wordBreak: "break-word"
        }, runText);
        runRow.title = "\u811a\u672c\u6bcf\u6b21\u6253\u5f00\u6d3b\u52a8\u9875\u90fd\u4f1a\u8bb0\u4e00\u6761\uff1b\u82e5\u957f\u65f6\u95f4\u505c\u5728\u201c\u5f85\u6267\u884c\u201d\uff0c\u8bf7\u7528\u83dc\u5355\u201c\u4e3a\u4ec0\u4e48\u6ca1\u8dd1\u201d\u81ea\u8bca";
        body.appendChild(runRow);
      }

      var capRow = boardElement("div", {
        display: "flex",
        gap: "4px",
        marginTop: "4px",
        flexWrap: "wrap"
      });
      [["fragment", "\u6253\u5361"], ["lottery", "\u62bd\u5956"], ["trial", "\u8bd5\u7528"], ["taskcenter", "\u4efb\u52a1"]].forEach(function (pair) {
        var on = !!registryInfo.caps[pair[0]];
        capRow.appendChild(boardElement("span", {
          padding: "0 6px",
          borderRadius: "4px",
          fontSize: "11px",
          lineHeight: "16px",
          background: on ? "#ecfdf3" : "#f2f4f7",
          color: on ? "#067647" : "#98a2b3",
          border: "1px solid " + (on ? "#a9dfba" : "#e4e7ec")
        }, pair[1]));
      });
      capRow.title = "\u7eff\u8272\uff1a\u5df2\u5728\u767b\u8bb0\u7684\u6d3b\u52a8\u9875\u91cc\u8bc6\u522b\u5230\u8be5\u7ec4\u4ef6\uff1b\u7070\u8272\uff1a\u672a\u8bc6\u522b\u5230";
      body.appendChild(capRow);

      if (!registryInfo.pageCount) {
        var hint = boardElement("div", {
          marginTop: "3px",
          fontSize: "11px",
          lineHeight: "15px",
          color: "#b54708"
        }, "\u8bf7\u5728\u6d4f\u89c8\u5668\u91cc\u6253\u5f00\u4e00\u6b21\u798f\u5229\u4e2d\u5fc3\u9875\uff0c\u811a\u672c\u4f1a\u81ea\u52a8\u767b\u8bb0");
        hint.title = "\u5ba2\u6237\u7aef\u5185\u7f6e\u6d4f\u89c8\u5668\u91cc\u6253\u5f00\u4e0d\u4f1a\u88ab\u767b\u8bb0\uff0c\u9700\u8981\u7528 Edge / Chrome \u6253\u5f00";
        body.appendChild(hint);
      } else if (!registryInfo.caps.fragment) {
        var hint2 = boardElement("div", {
          marginTop: "3px",
          fontSize: "11px",
          lineHeight: "15px",
          color: "#b54708"
        }, "\u672a\u8bc6\u522b\u5230\u6253\u5361\u7ec4\u4ef6\uff0c\u8bf7\u518d\u6253\u5f00\u4e00\u6b21\u798f\u5229\u4e2d\u5fc3\u9875");
        hint2.title = "\u82e5\u5df2\u6253\u5f00\u8fc7\u798f\u5229\u4e2d\u5fc3\u4ecd\u672a\u8bc6\u522b\uff0c\u8bf7\u7528\u83dc\u5355\u91cc\u7684\u300c\u8bca\u65ad\u6d3b\u52a8\u4efb\u52a1\u300d";
        body.appendChild(hint2);
      }

      host.appendChild(body);
    }
  }

  /* ==================== WPS activity tasks: fragment check-in / lottery / trial ====================
   * No activity_number is hard-coded. Every rubik2 activity page that this script ever sees
   * is recorded into a registry, and the components (check-in / lottery / trial) are then
   * identified from the page_info response at runtime.
   */

  function sleep(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  function loadRegistry() {
    try {
      var parsed = JSON.parse(GM_getValue(KEY_ACT_REGISTRY, "") || "{}");
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (_err) {
      return {};
    }
  }

  function saveRegistry(registry) {
    try {
      GM_setValue(KEY_ACT_REGISTRY, JSON.stringify(registry));
    } catch (_err) {
      log("registry save failed", _err);
    }
  }

  function parseActivityUrl(url) {
    var matched = String(url || "").match(/personal-act\.wps\.cn\/rubik2\/portal\/([^\/?#]+)\/([^\/?#]+)/);
    if (!matched) return null;
    return { activity: matched[1], page: matched[2] };
  }

  function registryKey(activity, page) {
    return activity + "|" + page;
  }

  function registerActivityFromUrl(url) {
    var parsed = parseActivityUrl(url);
    if (!parsed) return null;
    var registry = pruneRegistry(loadRegistry());
    var key = registryKey(parsed.activity, parsed.page);
    var entry = registry[key] || {};

    var cleanUrl = "";
    try {
      var absolute = new URL(String(url), location.href);
      absolute.searchParams.delete(AUTO_PARAM);
      absolute.hash = "";
      cleanUrl = absolute.href;
    } catch (_err) {
      cleanUrl = "https://personal-act.wps.cn/rubik2/portal/" + parsed.activity + "/" + parsed.page;
    }

    entry.activity = parsed.activity;
    entry.page = parsed.page;
    entry.url = cleanUrl;
    entry.seen = Date.now();
    registry[key] = entry;
    saveRegistry(registry);
    log("activity page registered", parsed.activity, parsed.page);
    return parsed;
  }

  function findActivityEntry(activity, page) {
    var registry = loadRegistry();
    var direct = registry[registryKey(activity, page)];
    if (direct) return direct;

    var keys = Object.keys(registry);
    for (var i = 0; i < keys.length; i += 1) {
      var entry = registry[keys[i]];
      if (!entry) continue;
      if (entry.page === page && (entry.activity === activity || keys[i] === activity)) return entry;
    }
    return null;
  }

  function discoverActivitiesFromDom() {
    var found = 0;
    Array.prototype.slice.call(document.querySelectorAll("a[href*='personal-act.wps.cn/rubik2/portal/']"))
      .forEach(function (link) {
        if (registerActivityFromUrl(link.href)) found += 1;
      });
    if (registerActivityFromUrl(location.href)) found += 1;
    return found;
  }

  function pruneRegistry(registry) {
    var cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    var keys = Object.keys(registry);
    var kept = {};
    var fresh = keys.filter(function (key) {
      var seen = Number(registry[key] && registry[key].seen) || 0;
      return seen >= cutoff;
    }).sort(function (a, b) {
      return (Number(registry[b].seen) || 0) - (Number(registry[a].seen) || 0);
    }).slice(0, 20);
    fresh.forEach(function (key) { kept[key] = registry[key]; });
    return kept;
  }

  function updateActivityCaps(activity, page, caps) {
    var registry = loadRegistry();
    var key = registryKey(activity, page);
    if (!registry[key]) {
      if (!registry[activity]) return;
      registry[activity].caps = caps;
      registry[activity].checkedAt = Date.now();
      saveRegistry(registry);
      return;
    }
    registry[key].caps = caps;
    registry[key].checkedAt = Date.now();
    saveRegistry(registry);
  }

  function activityCapabilityMap() {
    var registry = loadRegistry();
    var caps = {};
    Object.keys(registry).forEach(function (key) {
      ((registry[key] && registry[key].caps) || []).forEach(function (cap) { caps[cap] = true; });
    });
    return { pageCount: Object.keys(registry).length, caps: caps, keys: Object.keys(registry) };
  }

  function activityList() {
    var registry = loadRegistry();
    return Object.keys(registry)
      .map(function (key) {
        var entry = registry[key] || {};
        return {
          key: key,
          activity: entry.activity || key.split("|")[0],
          page: entry.page || key.split("|")[1],
          url: entry.url,
          seen: entry.seen
        };
      })
      .filter(function (item) { return item.activity && item.page; })
      .sort(function (a, b) { return (b.seen || 0) - (a.seen || 0); });
  }

  function activityRequest(activity, page, method, path, query, body) {
    return new Promise(function (resolve) {
      var entry = findActivityEntry(activity, page);
      var pageUrl = (entry && entry.url) || "https://personal-act.wps.cn/";

      var url = CFG.activityApiBase + path;
      if (query) {
        var pairs = Object.keys(query).map(function (key) {
          return encodeURIComponent(key) + "=" + encodeURIComponent(query[key]);
        });
        if (pairs.length) url += (url.indexOf("?") === -1 ? "?" : "&") + pairs.join("&");
      }

      var headers = {
        "Accept": "application/json, text/plain, */*",
        "Origin": "https://personal-act.wps.cn",
        "Referer": pageUrl
      };
      if (body) headers["Content-Type"] = "application/json";

      GM_xmlhttpRequest({
        method: method,
        url: url,
        headers: headers,
        data: body ? JSON.stringify(body) : undefined,
        timeout: CFG.requestTimeoutMs,
        anonymous: false,
        onload: function (response) {
          var json = null;
          try {
            json = JSON.parse(response.responseText);
          } catch (_err) {
            json = null;
          }
          resolve({ status: response.status, json: json, text: response.responseText || "" });
        },
        onerror: function () { resolve({ status: 0, json: null, text: "network request failed" }); },
        ontimeout: function () { resolve({ status: 0, json: null, text: "network request timed out" }); }
      });
    });
  }

  function activityFilter(activity, page) {
    var entry = findActivityEntry(activity, page);
    var storedUrl = (entry && entry.url) || "";
    var filter = { cs_from: "", mk_key: "", position: "" };
    try {
      var parsed = new URL(storedUrl);
      filter.cs_from = parsed.searchParams.get("cs_from") || "";
      filter.mk_key = parsed.searchParams.get("mk_key") || "";
      filter.position = parsed.searchParams.get("position") || "";
    } catch (_err) {
      // Fall back to the defaults below.
    }
    if (!filter.position) filter.position = "pc_rwzx_dibu";
    return filter;
  }

  function fetchPageInfo(activity, page) {
    return activityRequest(activity, page, "GET", "/page_info", {
      activity_number: activity,
      page_number: page,
      filter_params: JSON.stringify(activityFilter(activity, page))
    });
  }

  function notifyActivityVisit(activity, page) {
    // Opening a page in a real browser fires event_info before page_info. Some
    // pages hand out a daily reward on that call (e.g. one extra lottery draw on
    // the task-centre page), which api-only runs otherwise never trigger.
    return activityRequest(activity, page, "GET", "/event_info", {
      activity_number: activity,
      page_number: page
    });
  }

  function collectComponents(node, output) {
    var found = output || [];
    if (!node || typeof node !== "object") return found;
    if (Array.isArray(node)) {
      node.forEach(function (item) { collectComponents(item, found); });
      return found;
    }
    if (!node.component_number) node.component_number = node.componentNumber || node.number || node.uniq_number || node.uniqNumber || node.component_uniq_number;
    if (!node.component_node_id) node.component_node_id = node.componentNodeId || node.component_nodeid || node.node_id || node.nodeId;
    if (node.component_type == null) node.component_type = node.componentType != null ? node.componentType : node.type;
    if (node.component_number && node.component_node_id &&
      !found.some(function (existing) {
        return existing.component_number === node.component_number &&
          existing.component_node_id === node.component_node_id;
      })) {
      found.push(node);
    }
    Object.keys(node).forEach(function (key) {
      var value = node[key];
      if (value && typeof value === "object") collectComponents(value, found);
    });
    return found;
  }

  function classifyComponent(component) {
    if (!component) return "";
    if (component.fragment_collect) return "fragment";
    if (component.lottery || component.lottery_v2) return "lottery";
    if (component.divide_prize) return "trial";
    if (component.task_center || component.task_center_user_info) return "taskcenter";
    var type = Number(component.component_type || component.componentType || 0);
    if (type === 42) return "fragment";
    if (type === 45) return "lottery";
    if (type === 32) return "trial";
    if (type === 35 || type === 36) return "taskcenter";
    return "";
  }

  function isIntegralActivity(components) {
    return components.some(function (component) {
      return Object.keys(component).some(function (key) {
        return key.indexOf("integral_") === 0;
      });
    });
  }

  function findComponent(components, kind) {
    for (var i = 0; i < components.length; i += 1) {
      if (classifyComponent(components[i]) === kind) return components[i];
    }
    return null;
  }

  function activityOk(response) {
    if (!response) return false;
    if (response.status < 200 || response.status >= 300) return false;
    var json = response.json;
    if (!json || typeof json !== "object") return false;
    if (json.result === "ok" || json.success === true) return true;
    if (json.error) return false;
    var code = json.code;
    if (code === 0 || code === 200 || code === 1000000) return true;
    return json.data != null && (code === undefined || code === null);
  }

  function activityMessage(response) {
    var json = response && response.json;
    if (json && typeof json === "object") {
      var text = json.msg || json.message || json.errmsg || json.tips;
      if (!text && json.data && typeof json.data === "object") text = json.data.msg || json.data.tips;
      if (text) return String(text);
    }
    if (response && response.status) return "HTTP " + response.status;
    return String((response && response.text) || "").slice(0, 120) || "\u672a\u77e5\u539f\u56e0";
  }

  function postComponentAction(activity, page, component, fallbackType, action, payload) {
    var declaredType = Number(component.component_type || component.componentType || 0);
    var filter = activityFilter(activity, page);
    var body = {
      component_uniq_number: {
        activity_number: activity,
        page_number: page,
        component_number: component.component_number,
        component_node_id: component.component_node_id,
        filter_params: {
          cs_from: filter.cs_from || "",
          position: filter.position || ""
        }
      },
      component_type: declaredType || fallbackType,
      component_action: action
    };
    if (filter.mk_key) body.component_uniq_number.filter_params.mk_key = filter.mk_key;
    if (payload) {
      Object.keys(payload).forEach(function (key) { body[key] = payload[key]; });
    }
    return activityRequest(activity, page, "POST", "/component_action", null, body);
  }

  async function runFragmentTask(activity, page, component) {
    var collect = component.fragment_collect;
    if (!collect || typeof collect !== "object") {
      // The component was located, but the page payload carries no check-in state.
      // Never sign blindly here: a wrong series_id would reset the streak.
      return { ok: false, msg: "\u5df2\u627e\u5230\u6253\u5361\u7ec4\u4ef6\uff0c\u4f46\u7f3a\u5c11\u6253\u5361\u72b6\u6001\u6570\u636e\uff0c\u672a\u6267\u884c\uff08\u907f\u514d\u8fde\u7eed\u5929\u6570\u6e05\u96f6\uff09" };
    }
    var today = todayKey();
    var records = Array.isArray(collect.sign_records) ? collect.sign_records : [];
    var todayRecord = records.filter(function (record) {
      return record && record.sign_date === today;
    })[0];
    if (todayRecord && todayRecord.sign_status === "signed") {
      return { ok: true, msg: "\u4eca\u65e5\u5df2\u6253\u5361" };
    }

    var seriesId = collect.sign_series_id || "";
    var response = await submitFragment(activity, page, component, seriesId, !seriesId);
    if (!activityOk(response) && seriesId) {
      var detail = activityMessage(response);
      if (/not in se|series|invalid/i.test(detail)) {
        log("fragment series rejected, retry with a new series", detail);
        await sleep(CFG.taskRetryGapMs);
        response = await submitFragment(activity, page, component, "", true);
      }
    }
    if (!activityOk(response)) {
      return { ok: false, msg: "\u6253\u5361\u5931\u8d25\uff1a" + activityMessage(response) };
    }

    await sleep(CFG.taskRetryGapMs);
    var verified = await verifyFragment(activity, page, today);
    if (verified === true) return { ok: true, msg: "\u6253\u5361\u6210\u529f" };
    if (verified === false) return { ok: true, msg: "\u6253\u5361\u63d0\u4ea4\u6210\u529f\uff08\u672a\u56de\u8bfb\u786e\u8ba4\uff09" };
    return { ok: true, msg: "\u6253\u5361\u5df2\u63d0\u4ea4" };
  }

  function submitFragment(activity, page, component, seriesId, isNew) {
    return postComponentAction(activity, page, component, 42, "fragment_collect.sign_in", {
      fragment_collect: {
        sign_date: todayKey(),
        series_id: seriesId,
        is_new_sign_series: !!isNew
      }
    });
  }

  async function verifyFragment(activity, page, today) {
    var info = await fetchPageInfo(activity, page);
    if (!info.json) return null;
    var component = findComponent(collectComponents(info.json, []), "fragment");
    if (!component) return null;
    var records = (component.fragment_collect && component.fragment_collect.sign_records) || [];
    var record = records.filter(function (item) { return item && item.sign_date === today; })[0];
    if (!record) return false;
    return record.sign_status === "signed";
  }

  function trialSessionState(component) {
    var prize = component.divide_prize || {};
    var details = Array.isArray(prize.divide_prize_details) ? prize.divide_prize_details : [];
    var pending = details.filter(function (detail) {
      return detail && detail.has_join !== true;
    });
    return {
      prize: prize,
      details: details,
      pending: pending,
      remainTimes: prize.remain_times == null ? null : Number(prize.remain_times)
    };
  }

  async function verifyTrialMap(activity, page) {
    var info = await fetchPageInfo(activity, page);
    if (!info.json) return null;
    var component = findComponent(collectComponents(info.json, []), "trial");
    if (!component) return null;
    var details = (component.divide_prize && component.divide_prize.divide_prize_details) || [];
    if (!details.length) return null;
    var map = {};
    details.forEach(function (detail) {
      if (detail && detail.session_id) map[detail.session_id] = detail.has_join === true;
    });
    return map;
  }

  async function applyOneTrial(activity, page, component, target) {
    var payload = { divide_prize: {} };
    if (target && target.session_id) payload.divide_prize.session_id = target.session_id;
    if (target && target.cycle_id) payload.divide_prize.cycle_id = target.cycle_id;

    var preview = await postComponentAction(activity, page, component, 32, "divide_prize.preview", payload);
    if (!activityOk(preview)) {
      return { ok: false, msg: "\u9884\u89c8\u5931\u8d25\uff1a" + activityMessage(preview) };
    }
    await sleep(CFG.taskRetryGapMs);

    var signUp = await postComponentAction(activity, page, component, 32, "divide_prize.sign_up", payload);
    if (!activityOk(signUp)) {
      return { ok: false, msg: "\u7533\u8bf7\u5931\u8d25\uff1a" + activityMessage(signUp) };
    }
    return { ok: true, msg: "\u5df2\u63d0\u4ea4" };
  }

  async function runTrialTask(activity, page, component) {
    var prize = component.divide_prize || {};
    if (prize.sign_up_status === "signed" || prize.is_sign_up === true || prize.status === "signed") {
      return { ok: true, msg: "\u4eca\u65e5\u5df2\u7533\u8bf7" };
    }

    var state = trialSessionState(component);
    if (state.details.length && !state.pending.length) {
      return { ok: true, msg: "\u4eca\u65e5\u8bd5\u7528\u5df2\u7533\u8bf7\uff08" + state.details.length + " \u9879\u5747\u5df2\u53c2\u4e0e\uff09" };
    }
    if (!state.details.length && state.remainTimes !== null && state.remainTimes <= 0) {
      return { ok: true, msg: "\u4eca\u65e5\u8bd5\u7528\u540d\u989d\u5df2\u7528\u5b8c" };
    }

    // 三项试用可以同时参加，逐个申请，不要只挑第一项。
    var submitted = [];
    var failed = [];
    for (var i = 0; i < state.pending.length; i += 1) {
      var target = state.pending[i];
      var result = await applyOneTrial(activity, page, component, target);
      log("trial apply", target && target.title, result.msg);
      if (result.ok) submitted.push(target);
      else failed.push((target && target.title ? target.title + "\uff1a" : "") + result.msg);
      await sleep(CFG.taskGapMs);
    }

    if (!submitted.length) {
      return { ok: false, msg: "\u8bd5\u7528\u7533\u8bf7\u5168\u90e8\u5931\u8d25\uff1a" + (failed[0] || "\u672a\u77e5\u539f\u56e0") };
    }

    // Never trust the response alone: read has_join back from page_info.
    await sleep(CFG.taskRetryGapMs);
    var joinedMap = await verifyTrialMap(activity, page);
    if (!joinedMap) {
      return { ok: true, msg: "\u8bd5\u7528\u5df2\u63d0\u4ea4 " + submitted.length + " \u9879\uff08\u672a\u56de\u8bfb\u786e\u8ba4\uff09" };
    }

    var joined = state.pending.filter(function (item) {
      return item && joinedMap[item.session_id] === true;
    }).length;
    var total = state.pending.length;

    if (joined === total) return { ok: true, msg: "\u8bd5\u7528\u7533\u8bf7\u6210\u529f\uff08" + joined + "/" + total + " \u9879\uff09" };
    if (joined === 0) {
      return { ok: false, msg: "\u8bd5\u7528\u63d0\u4ea4\u540e\u5747\u672a\u751f\u6548\uff080/" + total + "\uff09" + (failed.length ? "\uff1a" + failed[0] : "") };
    }
    return { ok: false, msg: "\u8bd5\u7528\u90e8\u5206\u6210\u529f\uff08" + joined + "/" + total + "\uff09\uff0c\u4e0b\u6b21\u81ea\u52a8\u8865\u9f50" };
  }

  function lotterySessionState(component) {
    var key = component.lottery_v2 ? "lottery_v2" : "lottery";
    var lottery = component[key] || {};
    var list = Array.isArray(lottery.lottery_list) ? lottery.lottery_list : [];
    var active = list.filter(function (session) {
      return session && session.session_status === "IN_PROGRESS";
    })[0] || list[0] || null;

    var times;
    var sessionId;
    var costPoint = 0;
    if (active) {
      times = active.times == null ? null : Number(active.times);
      sessionId = Number(active.session_id || 0);
      costPoint = Number(active.cost_point || 0) || 0;
    } else {
      times = lottery.times == null ? null : Number(lottery.times);
      sessionId = Number(lottery.session_id || 0);
      costPoint = Number(lottery.cost_point || 0) || 0;
    }
    return { key: key, list: list, active: active, times: times, sessionId: sessionId, costPoint: costPoint };
  }

  async function runLotteryTask(activity, page, component) {
    var state = lotterySessionState(component);
    // cost_point is the only reliable signal: free pools have none, 初级场 charges积分.
    if (state.costPoint > 0 && GM_getValue(KEY_ALLOW_INTEGRAL, "") !== "1") {
      return { ok: true, skipped: true, msg: "\u8be5\u573a\u6b21\u6bcf\u6b21\u6d88\u8017 " + state.costPoint + " \u79ef\u5206\uff0c\u9ed8\u8ba4\u4e0d\u53c2\u4e0e\uff08\u83dc\u5355\u53ef\u5f00\u542f\uff09" };
    }
    if (state.times !== null && state.times <= 0) {
      return {
        ok: true,
        msg: "\u4eca\u65e5\u62bd\u5956\u6b21\u6570\u4e3a 0\uff08" + (state.list.length ? state.list.length + " \u4e2a\u573a\u6b21\u5747\u5df2\u7528\u5b8c" : "\u5df2\u7528\u5b8c") + "\uff09"
      };
    }

    var payload = {};
    payload[state.key] = {};
    if (state.sessionId) payload[state.key].session_id = state.sessionId;

    // Free pools can hold several draws; run them all in one pass (cap 20).
    // Point pools only ever auto-draw once, on explicit opt-in.
    var maxDraws = (state.costPoint > 0 || state.times === null) ? 1 : 20;
    var drawn = 0;
    var remaining = state.times;
    var lastMessage = "";

    for (var round = 0; round < maxDraws; round += 1) {
      if (remaining !== null && remaining <= 0) break;
      var before = remaining;

      var response = await postComponentAction(activity, page, component, 45, "lottery_v2.exec", payload);
      if (!activityOk(response)) {
        if (!drawn) return { ok: false, msg: "\u62bd\u5956\u5931\u8d25\uff1a" + activityMessage(response) };
        break;
      }
      lastMessage = activityMessage(response);
      drawn += 1;

      await sleep(CFG.taskRetryGapMs);
      var nowTimes = await verifyLottery(activity, page, state.sessionId, component.component_number);
      if (nowTimes === null) break;
      if (before !== null && nowTimes >= before) {
        if (drawn === 1) return { ok: false, msg: "\u62bd\u5956\u63a5\u53e3\u8fd4\u56de\u6210\u529f\uff0c\u4f46\u5269\u4f59\u6b21\u6570\u672a\u51cf\u5c11" };
        drawn -= 1;
        break;
      }
      remaining = nowTimes;
    }

    if (!drawn) {
      return { ok: false, msg: "\u62bd\u5956\u672a\u751f\u6548" };
    }
    return {
      ok: true,
      drawn: drawn,
      msg: "\u62bd\u5956 " + drawn + " \u6b21\u5df2\u6267\u884c" +
        (lastMessage ? "\uff1a" + lastMessage : "") +
        (remaining ? "\uff08\u5269\u4f59 " + remaining + " \u6b21\uff09" : "")
    };
  }

  async function runAllLotteries(activity, page, components) {
    var list = components.filter(function (c) { return classifyComponent(c) === "lottery"; });
    if (!list.length) return { ok: true, skipped: true, msg: "\u672c\u9875\u65e0\u62bd\u5956\u7ec4\u4ef6" };

    var messages = [];
    var failures = [];
    var totalDrawn = 0;
    var skippedCount = 0;

    for (var i = 0; i < list.length; i += 1) {
      var result;
      try {
        result = await runLotteryTask(activity, page, list[i]);
      } catch (err) {
        result = { ok: false, msg: "\u6267\u884c\u5f02\u5e38\uff1a" + (err && err.message || err) };
      }
      if (result.ok) {
        if (result.drawn) totalDrawn += result.drawn;
        if (result.skipped) skippedCount += 1;
        if (messages.indexOf(result.msg) === -1) messages.push(result.msg);
      } else {
        failures.push(result.msg);
      }
      if (i < list.length - 1) await sleep(CFG.taskGapMs);
    }

    if (failures.length) return { ok: false, msg: failures[0] };
    if (totalDrawn > 0) return { ok: true, drawn: totalDrawn, msg: messages.join("\uff1b") };
    if (skippedCount && skippedCount === list.length) {
      return { ok: true, skipped: true, msg: messages[0] || "\u672c\u9875\u62bd\u5956\u5747\u4e3a\u79ef\u5206\u573a\uff0c\u5df2\u8df3\u8fc7" };
    }
    return { ok: true, msg: messages.join("\uff1b") || "\u4eca\u65e5\u65e0\u53ef\u7528\u62bd\u5956\u6b21\u6570" };
  }

  async function verifyLottery(activity, page, sessionId, componentNumber) {
    var info = await fetchPageInfo(activity, page);
    if (!info.json) return null;
    var lotteries = collectComponents(info.json, []).filter(function (c) {
      return classifyComponent(c) === "lottery";
    });
    var component = null;
    if (componentNumber) {
      component = lotteries.filter(function (c) { return c.component_number === componentNumber; })[0] || null;
    }
    if (!component) component = lotteries[0] || null;
    if (!component) return null;
    var state = lotterySessionState(component);
    if (!state.active) return null;
    if (sessionId && Number(state.active.session_id) !== Number(sessionId)) return null;
    return state.times;
  }

  /* ---- Task centre: task_center.check / finish / reward ---- */

  function collectTaskItems(node, output, strict) {
    var found = output || [];
    if (!node || typeof node !== "object") return found;
    if (Array.isArray(node)) {
      node.forEach(function (item) { collectTaskItems(item, found, strict); });
      return found;
    }
    var id = node.task_id != null ? node.task_id : node.taskId;
    // Loose mode also accepts a plain "id" next to a display name, which is how the
    // page component describes its cards. Strict mode keeps only real task ids.
    if (id == null && !strict && node.id != null &&
      (node.task_name || node.taskName || node.task_title || node.title || node.name)) {
      id = node.id;
    }
    if (id != null) {
      if (node.task_id == null) node.task_id = id;
      if (!found.some(function (item) { return String(item.task_id) === String(id); })) {
        found.push(node);
      }
    }
    Object.keys(node).forEach(function (key) {
      var value = node[key];
      if (value && typeof value === "object") collectTaskItems(value, found, strict);
    });
    return found;
  }

  function isPlausibleTask(item) {
    var title = taskTitle(item);
    if (!title || title.length > 40) return false;
    if (/https?:\/\//i.test(title)) return false;
    return true;
  }

  function taskTitle(item) {
    var keys = ["task_name", "taskName", "title", "name", "task_title", "desc", "description"];
    for (var i = 0; i < keys.length; i += 1) {
      var value = item[keys[i]];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return "";
  }

  function taskFinishedFlag(item) {
    var keys = ["is_finish", "isFinish", "finished", "is_done", "isDone", "finish_status", "task_status", "status", "state"];
    for (var i = 0; i < keys.length; i += 1) {
      var value = item[keys[i]];
      if (value === true) return true;
      if (value === false) return false;
      if (typeof value === "string") {
        if (/^(?:finish|finished|done|complete|completed|rewarded|received)$/i.test(value)) return true;
        if (/^(?:unfinish|unfinished|todo|pending|init|unreceived)$/i.test(value)) return false;
      }
      if (typeof value === "number") {
        if (value === 2 || value === 3) return true;
        if (value === 0 || value === 1) return false;
      }
    }
    return null;
  }

  function isExcludedTask(title) {
    return /\u5f00\u901a\u4f1a\u5458|\u9080\u8bf7\u597d\u53cb|\u7eed\u8d39|\u652f\u4ed8|\u8d2d\u4e70/.test(String(title || ""));
  }

  async function runTaskCenterTask(activity, page, component) {
    var check = await postComponentAction(activity, page, component, 35, "task_center.check", { task_center: {} });
    try {
      GM_setValue(KEY_TC_RAW, JSON.stringify({
        at: Date.now(),
        target: activity + "/" + page,
        raw: String(check.text || "").slice(0, 40000)
      }));
    } catch (_err) {
      // ignore
    }
    if (!activityOk(check)) {
      return { ok: false, msg: "\u4efb\u52a1\u5217\u8868\u83b7\u53d6\u5931\u8d25\uff1a" + activityMessage(check) };
    }

    var items = collectTaskItems(check.json, [], true);
    var itemSource = "check";
    if (!items.length && component) {
      // The check response can come back with total=0 / empty task_record; in that
      // case the task definitions only exist in the page component payload.
      var scope = component.task_center || component.task_center_user_info || component;
      items = collectTaskItems(scope, [], true);
      itemSource = "component";
      if (!items.length) {
        items = collectTaskItems(scope, [], false).filter(isPlausibleTask);
        itemSource = "component-loose";
      }
      if (items.length) log("task list recovered from the page component", items.length, itemSource);
    }
    log("task_center items", items.length, itemSource, items.map(function (item) {
      return (item.task_id != null ? item.task_id : item.taskId) + ":" + (taskTitle(item) || "?") + ":" + String(taskFinishedFlag(item));
    }).join(" | "));

    if (!items.length) {
      var payload = (check.json && check.json.data) || {};
      var center = payload.task_center || {};
      var total = center.total == null ? "?" : center.total;
      var recordCount = Array.isArray(center.task_record) ? center.task_record.length : "?";
      var rawLen = String(check.text || "").length;
      return {
        ok: false,
        msg: "\u4efb\u52a1\u4e2d\u5fc3\u672a\u4e0b\u53d1\u4efb\u52a1\u5217\u8868\uff08total=" + total + "\uff0ctask_record=" + recordCount + "\uff0c\u54cd\u5e94 " + rawLen + " \u5b57\uff09\u3002\u8bf7\u70b9\u83dc\u5355\u300c\u67e5\u770b\u4efb\u52a1\u4e2d\u5fc3\u7ec4\u4ef6\u300d\u628a\u7ec4\u4ef6\u5185\u5bb9\u53d1\u6211"
      };
    }
    if (items.length > 60) {
      var sample = items.slice(0, 3).map(function (item) {
        return item.task_id + ":" + (taskTitle(item) || "?");
      }).join(" / ");
      return { ok: false, msg: "\u89e3\u6790\u5230 " + items.length + " \u4e2a\u5019\u9009\u4efb\u52a1\uff08" + itemSource + "\uff09\uff0c\u6570\u91cf\u5f02\u5e38\u672a\u6267\u884c\uff1a" + sample };
    }

    var doneCount = 0;
    var skipped = 0;
    var refused = 0;
    var failed = [];

    for (var i = 0; i < items.length; i += 1) {
      var item = items[i];
      var id = item.task_id != null ? item.task_id : item.taskId;
      var title = taskTitle(item);

      if (isExcludedTask(title)) {
        skipped += 1;
        log("task skip (excluded)", id, title);
        continue;
      }
      if (taskFinishedFlag(item) === true) {
        skipped += 1;
        log("task skip (already finished)", id, title);
        continue;
      }

      var finish = await postComponentAction(activity, page, component, 35, "task_center.finish", { task_center: { task_id: id } });

      // "完成一次 XXX" style tasks must be started first; "体验一次 XXX" can finish directly.
      if (!activityOk(finish)) {
        log("task finish rejected, trying start", id, title, activityMessage(finish));
        var started = await postComponentAction(activity, page, component, 35, "task_center.start", { task_center: { task_id: id } });
        if (activityOk(started)) {
          await sleep(CFG.taskStartWaitMs);
          finish = await postComponentAction(activity, page, component, 35, "task_center.finish", { task_center: { task_id: id } });
        } else {
          log("task start rejected", id, title, activityMessage(started));
        }
      }

      if (!activityOk(finish)) {
        skipped += 1;
        refused += 1;
        log("task finish rejected", id, title, activityMessage(finish));
        await sleep(CFG.taskRetryGapMs);
        continue;
      }

      await sleep(1200);
      var reward = await postComponentAction(activity, page, component, 35, "task_center.reward", { task_center: { task_id: id } });
      if (activityOk(reward)) {
        doneCount += 1;
        log("task done", id, title);
      } else {
        failed.push((title || id) + "\uff1a" + activityMessage(reward));
        log("task reward failed", id, title, activityMessage(reward));
      }
      await sleep(CFG.taskCenterGapMs);
    }

    if (!doneCount && !failed.length) {
      if (refused) {
        return {
          ok: true,
          skipped: true,
          msg: "\u89e3\u6790\u5230 " + items.length + " \u4e2a\u5019\u9009\u4efb\u52a1\uff0c\u4f46 " + refused + " \u9879\u88ab\u670d\u52a1\u7aef\u62d2\u7edd\uff08\u53ef\u80fd\u5df2\u5b8c\u6210\u6216 task_id \u5bf9\u4e0d\u4e0a\uff09"
        };
      }
      return { ok: true, msg: "\u65e0\u53ef\u5b8c\u6210\u4efb\u52a1\uff08" + items.length + " \u9879\u5747\u5df2\u5b8c\u6210\u6216\u5df2\u6392\u9664\uff09" };
    }
    if (!doneCount && failed.length) {
      return { ok: false, msg: "\u4efb\u52a1\u5956\u52b1\u9886\u53d6\u5931\u8d25\uff1a" + failed[0] };
    }
    return {
      ok: failed.length === 0,
      msg: "\u4efb\u52a1\u5956\u52b1\u5df2\u9886\u53d6 " + doneCount + " \u9879" +
        (skipped ? "\uff0c\u8df3\u8fc7 " + skipped + " \u9879" : "") +
        (failed.length ? "\uff0c\u5931\u8d25 " + failed.length + " \u9879" : "")
    };
  }

  function loadTaskState() {
    try {
      var parsed = JSON.parse(GM_getValue(KEY_TASK_STATE, "") || "{}");
      if (!parsed || typeof parsed !== "object") return {};
      // A stale "complete" left behind by an older build silently blocks every
      // later run, which looks exactly like "nothing happens". Drop it on upgrade.
      if (parsed.v !== SCRIPT_VERSION) return {};
      return parsed;
    } catch (_err) {
      return {};
    }
  }

  function buildStartupDiagnosis() {
    var lines = [];
    lines.push("== WPS \u542f\u52a8\u81ea\u8bca " + new Date().toLocaleString() + " ==");
    lines.push("\u811a\u672c\u7248\u672c\uff1a" + SCRIPT_VERSION);
    lines.push("\u5f53\u524d\u9875\u9762\uff1a" + location.href);
    lines.push("\u662f\u5426\u6d3b\u52a8\u9875\uff1a" + (isActivityPage() ? "\u662f" : "\u5426"));
    lines.push("\u662f\u5426\u793e\u533a\u9875\uff1a" + (isCommunityPage() ? "\u662f" : "\u5426"));
    try {
      lines.push("\u662f\u5426\u811a\u672c\u81ea\u5f00\u6807\u8bb0\uff1a" + (new URL(location.href).searchParams.get(AUTO_PARAM) === "1" ? "\u662f\uff08\u4e0d\u4f1a\u81ea\u52a8\u6267\u884c\u4efb\u52a1\uff09" : "\u5426"));
    } catch (_err) {
      lines.push("\u662f\u5426\u811a\u672c\u81ea\u5f00\u6807\u8bb0\uff1a\u89e3\u6790\u5931\u8d25");
    }

    var list = activityList();
    lines.push("");
    lines.push("\u767b\u8bb0\u7684\u6d3b\u52a8\u9875\uff1a" + list.length + " \u4e2a");
    list.forEach(function (item, index) {
      lines.push("  [" + (index + 1) + "] " + item.activity + " / " + item.page + "  \u6700\u540e\u8bbf\u95ee " + new Date(item.seen || 0).toLocaleString());
    });

    lines.push("");
    lines.push("\u4efb\u52a1\u72b6\u6001\uff1a" + (GM_getValue(KEY_TASK_STATE, "") || "(\u7a7a)"));
    lines.push("\u770b\u677f\u6570\u636e\uff1a" + (GM_getValue(KEY_BOARD, "") || "(\u7a7a)"));
    lines.push("\u8fd0\u884c\u8bb0\u5f55\uff1a" + (GM_getValue(KEY_RUN_INFO, "") || "(\u7a7a)"));
    lines.push("\u5f85\u6267\u884c\u6570\uff1a" + boardPendingCount());
    lines.push("GM_xmlhttpRequest\uff1a" + (typeof GM_xmlhttpRequest === "function" ? "\u53ef\u7528" : "\u4e0d\u53ef\u7528\uff08\u5f02\u5e38\uff09"));
    lines.push("GM_info \u7248\u672c\uff1a" + (typeof GM_info !== "undefined" && GM_info.script ? GM_info.script.version : "\u672a\u77e5"));
    return lines.join("\n");
  }

  function saveRunInfo(info) {
    try {
      GM_setValue(KEY_RUN_INFO, JSON.stringify(info || {}));
    } catch (_err) {
      // ignore
    }
  }

  function loadRunInfo() {
    try {
      var parsed = JSON.parse(GM_getValue(KEY_RUN_INFO, "") || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_err) {
      return {};
    }
  }

  function taskLabel(kind) {
    return kind === "fragment" ? "\u6253\u5361"
      : kind === "lottery" ? "\u62bd\u5956"
        : kind === "taskcenter" ? "\u4efb\u52a1"
          : "\u8bd5\u7528";
  }

  async function runActivityTasks(force) {
    if (typeof GM_xmlhttpRequest !== "function") return;

    discoverActivitiesFromDom();
    var list = activityList();
    if (!list.length) {
      log("no activity page registered yet; open the WPS welfare center once so it can be recorded");
      renderBoard();
      if (force) showTopToast("\u672a\u767b\u8bb0\u6d3b\u52a8\u9875\uff0c\u8bf7\u5148\u624b\u52a8\u6253\u5f00\u4e00\u6b21\u798f\u5229\u4e2d\u5fc3", "progress", 8000);
      return;
    }

    var day = todayKey();
    var state = loadTaskState();
    if (state.day !== day) state = { v: SCRIPT_VERSION, day: day, done: {}, complete: false };
    state.v = SCRIPT_VERSION;
    var runStartedAt = Date.now();
    saveRunInfo({ startedAt: runStartedAt, phase: "scanning", pages: list.length });
    renderBoard();
    if (!force && state.complete) {
      var pendingCount = boardPendingCount();
      if (!pendingCount) {
        log("activity tasks were already completed today");
        saveRunInfo({ startedAt: Date.now(), phase: "skipped-complete", pages: list.length });
        renderBoard();
        return;
      }
      log("state says complete but the board still has " + pendingCount + " pending item(s); running anyway");
    }

    var lines = [];
    var failures = 0;
    var seenAny = false;
    var handled = {};
    var pageErrors = [];
    var scannedPages = 0;
    var diagNote = "";
    // Lottery runs only after every task has been claimed: tasks can grant fresh
    // draw attempts, and those must be counted before we look at "times left".
    var lotteryPages = [];

    for (var i = 0; i < list.length; i += 1) {
      var item = list[i];
      // Pretend to be a page visit first: some pages grant a daily bonus on it.
      var visit = await notifyActivityVisit(item.activity, item.page);
      if (visit && visit.json) log("event_info " + item.activity + " ->", visit.json.result || visit.json.code || "ok");
      else log("event_info failed", item.activity, visit && visit.status);
      var info = await fetchPageInfo(item.activity, item.page);
      if (!info.json) {
        log("page_info failed for " + item.activity, info.status, info.text.slice(0, 160));
        pageErrors.push(item.activity + "\uff1a\u6d3b\u52a8\u9875\u4fe1\u606f\u83b7\u53d6\u5931\u8d25\uff08" + (info.status ? "HTTP " + info.status : "\u7f51\u7edc\u5f02\u5e38") + "\uff09");
        continue;
      }

      var components = collectComponents(info.json, []);
      scannedPages += 1;

      var serverFailure = "";
      if (info.json.result && info.json.result !== "ok") serverFailure = String(info.json.msg || info.json.message || ("result=" + info.json.result));
      else if (info.json.code != null && info.json.code !== 0 && info.json.code !== 200 && info.json.code !== 1000000) serverFailure = String(info.json.msg || info.json.message || ("code=" + info.json.code));
      if (serverFailure) {
        log("page_info rejected for " + item.activity, serverFailure);
        pageErrors.push(item.activity + "\uff1a" + serverFailure);
        continue;
      }

      if (!components.length && !diagNote) {
        diagNote = "\u9876\u5c42\u5b57\u6bb5 " + Object.keys(info.json).join("/") + "\uff0c\u957f\u5ea6 " + JSON.stringify(info.json).length;
      }

      var integralPage = isIntegralActivity(components);
      if (integralPage) log("activity " + item.activity + " contains integral components; point lotteries are skipped individually");
      var foundCaps = [];
      ["fragment", "lottery", "trial", "taskcenter"].forEach(function (kind) {
        if (findComponent(components, kind)) foundCaps.push(kind);
      });
      updateActivityCaps(item.activity, item.page, foundCaps);
      log("activity " + item.activity + " / " + item.page + " -> " + components.length + " component(s)", foundCaps.join(",") || "none");

      var taskCenterComp = findComponent(components, "taskcenter");
      if (taskCenterComp) {
        try {
          GM_setValue(KEY_TC_COMP, JSON.stringify({
            at: Date.now(),
            target: item.activity + "/" + item.page,
            comp: taskCenterComp
          }));
        } catch (_err) {
          // ignore
        }
      }

      if (findComponent(components, "lottery")) {
        lotteryPages.push({ activity: item.activity, page: item.page, components: components });
      }

      var tasks = [
        { kind: "trial", component: findComponent(components, "trial"), run: runTrialTask },
        { kind: "fragment", component: findComponent(components, "fragment"), run: runFragmentTask },
        { kind: "taskcenter", component: taskCenterComp, run: runTaskCenterTask }
      ];

      for (var t = 0; t < tasks.length; t += 1) {
        var task = tasks[t];
        if (!task.component) continue;
        seenAny = true;

        var doneKey = item.activity + "|" + task.kind;
        if (!force && state.done[doneKey]) {
          lines.push(taskLabel(task.kind) + "\u5df2\u5b8c\u6210");
          setTaskStatus(task.kind, "ok", "\u4eca\u65e5\u5df2\u5b8c\u6210");
          handled[task.kind] = true;
          continue;
        }

        setTaskStatus(task.kind, "running", "");
        var result;
        try {
          result = await task.run(item.activity, item.page, task.component);
        } catch (err) {
          log("task " + task.kind + " threw", err);
          result = { ok: false, msg: "\u6267\u884c\u5f02\u5e38\uff1a" + (err && err.message || err) };
        }

        log("[" + taskLabel(task.kind) + "]", result.msg);
        lines.push(taskLabel(task.kind) + (result.ok ? "\u2713" : "\u2717"));
        handled[task.kind] = true;
        if (result.skipped) {
          setTaskStatus(task.kind, "skip", result.msg);
        } else if (result.ok) {
          state.done[doneKey] = true;
          setTaskStatus(task.kind, "ok", result.msg);
        } else {
          failures += 1;
          setTaskStatus(task.kind, "fail", result.msg);
        }

        await sleep(CFG.taskGapMs);
      }
    }

    // Phase 2 — lottery. Every task above has been handled, so any draw attempts
    // granted by them are already visible; re-read page_info to get the real count.
    for (var q = 0; q < lotteryPages.length; q += 1) {
      var lotto = lotteryPages[q];
      var fresh = await fetchPageInfo(lotto.activity, lotto.page);
      var lottoComponents = fresh.json ? collectComponents(fresh.json, []) : lotto.components;
      var lottoComp = findComponent(lottoComponents, "lottery");
      if (!lottoComp) continue;

      seenAny = true;
      var lottoKey = lotto.activity + "|lottery";
      if (!force && state.done[lottoKey]) {
        lines.push(taskLabel("lottery") + "\u5df2\u5b8c\u6210");
        setTaskStatus("lottery", "ok", "\u4eca\u65e5\u5df2\u5b8c\u6210");
        handled.lottery = true;
        continue;
      }

      setTaskStatus("lottery", "running", "");
      var lottoResult;
      try {
        lottoResult = await runAllLotteries(lotto.activity, lotto.page, lottoComponents);
      } catch (err) {
        log("task lottery threw", err);
        lottoResult = { ok: false, msg: "\u6267\u884c\u5f02\u5e38\uff1a" + (err && err.message || err) };
      }

      log("[lottery]", lottoResult.msg);
      lines.push(taskLabel("lottery") + (lottoResult.ok ? "\u2713" : "\u2717"));
      handled.lottery = true;
      if (lottoResult.skipped) {
        setTaskStatus("lottery", "skip", lottoResult.msg);
      } else if (lottoResult.ok) {
        state.done[lottoKey] = true;
        setTaskStatus("lottery", "ok", lottoResult.msg);
      } else {
        failures += 1;
        setTaskStatus("lottery", "fail", lottoResult.msg);
      }

      await sleep(CFG.taskGapMs);
    }

    ["fragment", "lottery", "trial", "taskcenter"].forEach(function (kind) {
      if (handled[kind]) return;
      if (pageErrors.length) {
        setTaskStatus(kind, "fail", pageErrors[0]);
        failures += 1;
      } else {
        var reason = scannedPages <= 1
          ? "\u53ea\u767b\u8bb0\u4e86 " + scannedPages + " \u4e2a\u6d3b\u52a8\u9875\uff0c\u91cc\u9762\u6ca1\u6709\u6b64\u7ec4\u4ef6\uff1b\u798f\u5229\u4e2d\u5fc3\u9875\u53ef\u80fd\u5c1a\u672a\u767b\u8bb0\uff08\u6253\u5f00\u4e00\u6b21\u5373\u53ef\uff09"
          : "\u5df2\u626b\u63cf " + scannedPages + " \u4e2a\u6d3b\u52a8\u9875\uff0c\u5747\u672a\u627e\u5230\u8be5\u4efb\u52a1\u7ec4\u4ef6";
        if (diagNote) reason += "\uff08" + diagNote + "\uff09";
        setTaskStatus(kind, "skip", reason);
      }
    });

    var boardNow = loadBoard();
    var okCount = 0;
    var skipCount = 0;
    var failCount = 0;
    Object.keys(boardNow.items || {}).forEach(function (key) {
      var status = boardNow.items[key].status;
      if (status === "ok") okCount += 1;
      else if (status === "skip") skipCount += 1;
      else if (status === "fail") failCount += 1;
    });

    // Only a run where every task reached a final state counts as done; skip is a
    // legitimate final state (already signed / no quota left), fail is not.
    state.v = SCRIPT_VERSION;
    state.complete = failures === 0 && seenAny && boardPendingCount() === 0;
    try {
      GM_setValue(KEY_TASK_STATE, JSON.stringify(state));
    } catch (_err) {
      log("task state save failed", _err);
    }
    saveRunInfo({
      startedAt: runStartedAt,
      finishedAt: Date.now(),
      phase: "done",
      pages: list.length,
      ok: okCount,
      skip: skipCount,
      fail: failCount
    });

    if (!seenAny) {
      log("no check-in / lottery / trial component found on the registered pages");
      if (force) showTopToast("\u5df2\u767b\u8bb0\u7684\u6d3b\u52a8\u9875\u91cc\u6ca1\u6709\u53ef\u6267\u884c\u7684\u4efb\u52a1\u7ec4\u4ef6", "progress", 8000);
      return;
    }

    var summary = lines.join("  ");
    log("activity tasks finished", summary);
    renderBoard();
    showTopToast(summary, failures === 0 ? "success" : "error", failures === 0 ? 5200 : 9000);
  }

  function copyPlainText(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_err) {
      // Fall through to the legacy path.
    }
    try {
      var area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      var ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch (_err) {
      return false;
    }
  }

  async function diagnoseActivities() {
    var list = activityList();
    var lines = [];
    lines.push("== WPS \u6d3b\u52a8\u8bca\u65ad " + new Date().toLocaleString() + " ==");
    var scriptVersion = "unknown";
    try {
      if (typeof GM_info !== "undefined" && GM_info && GM_info.script) scriptVersion = GM_info.script.version;
    } catch (_err) {
      // Keep the fallback label.
    }
    lines.push("\u4ee3\u7801\u7248\u672c\uff1a" + scriptVersion);
    lines.push("\u767b\u8bb0\u7684\u6d3b\u52a8\u9875\uff1a" + list.length + " \u4e2a");
    list.forEach(function (item, index) {
      lines.push("  [" + (index + 1) + "] " + item.activity + " / " + item.page + "   \u6700\u540e\u8bbf\u95ee " + new Date(item.seen || 0).toLocaleString());
    });
    if (!list.length) {
      lines.push("\u7ed3\u8bba\uff1a\u4e00\u4e2a\u6d3b\u52a8\u9875\u90fd\u6ca1\u767b\u8bb0\u3002");
    }

    for (var i = 0; i < list.length; i += 1) {
      var item = list[i];
      var info = await fetchPageInfo(item.activity, item.page);
      lines.push("");
      lines.push("-- " + item.activity + " / " + item.page);
      lines.push("   HTTP " + info.status + (info.json ? "" : " / \u54cd\u5e94\u4e0d\u662f JSON"));
      if (!info.json) {
        lines.push("   \u54cd\u5e94\u7247\u6bb5\uff1a" + String(info.text || "").slice(0, 200));
        continue;
      }
      lines.push("   \u9876\u5c42\u5b57\u6bb5\uff1a" + Object.keys(info.json).join(", "));
      lines.push("   result/code\uff1a" + (info.json.result != null ? info.json.result : info.json.code) +
        " / msg\uff1a" + (info.json.msg || info.json.message || ""));
      lines.push("   \u8bf7\u6c42\u53c2\u6570\uff1a" + JSON.stringify(activityFilter(item.activity, item.page)));
      lines.push("   data \u7c7b\u578b\uff1a" + (Array.isArray(info.json.data) ? "\u6570\u7ec4(" + info.json.data.length + ")" : typeof info.json.data));
      var components = collectComponents(info.json, []);
      lines.push("   \u8bc6\u522b\u5230\u7684\u7ec4\u4ef6\u6570\uff1a" + components.length);
      var kinds = {};
      var typeCount = {};
      components.forEach(function (comp) {
        var kind = classifyComponent(comp) || "other";
        kinds[kind] = (kinds[kind] || 0) + 1;
        var t = String(comp.component_type);
        typeCount[t] = (typeCount[t] || 0) + 1;
      });
      lines.push("   \u5206\u7c7b\uff1a" + JSON.stringify(kinds));
      lines.push("   type \u5206\u5e03\uff1a" + JSON.stringify(typeCount));
      components.slice(0, 40).forEach(function (comp, index) {
        var fieldNames = Object.keys(comp).filter(function (key) {
          return key !== "ui_form_data" && key !== "style_form_data";
        });
        lines.push("     #" + (index + 1) + " " + comp.component_number + " type=" + comp.component_type +
          " node=" + comp.component_node_id + " => " + (classifyComponent(comp) || "other") +
          "  \u5b57\u6bb5:" + fieldNames.join(","));
      });
      var raw = JSON.stringify(info.json);
      lines.push("   \u54cd\u5e94\u957f\u5ea6\uff1a" + raw.length);

      lines.push("   \u79ef\u5206\u6d3b\u52a8\uff1a" + (isIntegralActivity(components) ? "\u662f\uff08\u62bd\u5956\u9ed8\u8ba4\u8df3\u8fc7\uff09" : "\u5426"));

      ["fragment", "lottery", "trial", "taskcenter"].forEach(function (kind) {
        var comp = findComponent(components, kind);
        if (!comp) return;
        var slim = {};
        Object.keys(comp).forEach(function (key) {
          if (key === "global_info") return;
          if ((key === "ui_form_data" || key === "style_form_data") && kind !== "taskcenter") return;
          slim[key] = comp[key];
        });
        var limit = kind === "taskcenter" ? 3600 : 2400;
        lines.push("   [" + kind + "] \u5b8c\u6574\u5185\u5bb9\uff1a" + JSON.stringify(slim).slice(0, limit));
      });

      lines.push("   \u54cd\u5e94\u7247\u6bb5\uff1a" + raw.slice(0, 700));
    }

    var report = lines.join("\n");
    log(report);
    showTextPanel("\u6d3b\u52a8\u8bca\u65ad\u7ed3\u679c", report);
    showTopToast("\u8bca\u65ad\u5b8c\u6210\uff0c\u7ed3\u679c\u5df2\u5f39\u51fa\uff0c\u6309 Ctrl+C \u590d\u5236", "success", 5000);
    return report;
  }

  /* ==================== Request spy (for analysing task-center endpoints) ==================== */

  function pageWindow() {
    try {
      if (typeof unsafeWindow !== "undefined" && unsafeWindow) return unsafeWindow;
    } catch (_err) {
      // Falls back to the sandboxed window.
    }
    return window;
  }

  function installRequestSpy() {
    var page = pageWindow();
    if (page.__wpsSpyInstalled) return false;

    page.__wpsSpyLog = [];
    page.__wpsSpyInstalled = true;

    var XHR = page.XMLHttpRequest;
    if (XHR && XHR.prototype) {
      var originalOpen = XHR.prototype.open;
      var originalSend = XHR.prototype.send;
      XHR.prototype.open = function (method, url) {
        this.__wpsSpy = { method: method, url: String(url) };
        return originalOpen.apply(this, arguments);
      };
      XHR.prototype.send = function (body) {
        try {
          var meta = this.__wpsSpy;
          if (meta && /personal-(act|bus)\.wps\.cn/.test(meta.url)) {
            page.__wpsSpyLog.push({
              method: meta.method,
              url: meta.url,
              body: typeof body === "string" ? body.slice(0, 1500) : "",
              at: Date.now()
            });
          }
        } catch (_err) {
          // Never break the page request.
        }
        return originalSend.apply(this, arguments);
      };
    }

    if (typeof page.fetch === "function") {
      var originalFetch = page.fetch;
      page.fetch = function (input, init) {
        try {
          var url = typeof input === "string" ? input : (input && input.url);
          if (/personal-(act|bus)\.wps\.cn/.test(String(url))) {
            page.__wpsSpyLog.push({
              method: (init && init.method) || "GET",
              url: String(url),
              body: init && typeof init.body === "string" ? init.body.slice(0, 1500) : "",
              at: Date.now()
            });
          }
        } catch (_err) {
          // Ignore.
        }
        return originalFetch.apply(this, arguments);
      };
    }

    log("request spy installed");
    return true;
  }

  function spyLogText() {
    var page = pageWindow();
    var entries = (page.__wpsSpyLog || []).filter(function (entry) {
      return !/activity-rubik\/activity\/(page_info|component_action)/.test(entry.url) ||
        /component_action/.test(entry.url);
    });
    if (!entries.length) return "";
    return entries.map(function (entry, index) {
      return "#" + (index + 1) + " " + entry.method + " " + entry.url + "\n    body: " + (entry.body || "(\u7a7a)");
    }).join("\n");
  }

  function scanTaskButtons() {
    var candidates = Array.prototype.slice.call(document.querySelectorAll("button,a,div,span"))
      .filter(function (element) {
        return /^\u53bb\u5b8c\u6210$|^\u7acb\u5373\u9886\u53d6$|^\u53bb\u9886\u53d6$/.test(normalizeText(element));
      });

    if (!candidates.length) return "\u9875\u9762\u4e0a\u6ca1\u6709\u627e\u5230\u300c\u53bb\u5b8c\u6210\u300d\u6309\u94ae";

    var lines = [];
    candidates.forEach(function (element, index) {
      var clickable = findClickableAncestor(element) || element;
      var card = clickable.parentElement;
      var depth = 0;
      while (card && depth < 3 && normalizeText(card).length < 12) {
        card = card.parentElement;
        depth += 1;
      }
      lines.push("#" + (index + 1) +
        " <" + clickable.tagName.toLowerCase() + ">" +
        " class=\"" + String(clickable.className || "") + "\"" +
        " href=" + (clickable.getAttribute && clickable.getAttribute("href") || "-") +
        " | \u5361\u7247: " + (card ? normalizeText(card).slice(0, 50) : "-"));
    });
    return lines.join("\n");
  }

  function showTextPanel(title, text) {
    var existing = document.getElementById(PANEL_TEXT_ID);
    if (existing) existing.remove();

    var overlay = document.createElement("div");
    overlay.id = PANEL_TEXT_ID;
    Object.assign(overlay.style, {
      position: "fixed", top: "0", left: "0", right: "0", bottom: "0",
      zIndex: "2147483647",
      background: "rgba(16, 24, 40, 0.45)",
      display: "flex", alignItems: "center", justifyContent: "center",
      padding: "32px",
      fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif"
    });

    var box = document.createElement("div");
    Object.assign(box.style, {
      width: "min(820px, 94vw)", maxHeight: "82vh",
      background: "#ffffff", borderRadius: "10px",
      boxShadow: "0 20px 48px rgba(16, 24, 40, 0.24)",
      display: "flex", flexDirection: "column", overflow: "hidden"
    });

    var head = document.createElement("div");
    Object.assign(head.style, {
      display: "flex", alignItems: "center", gap: "10px",
      padding: "12px 16px", borderBottom: "1px solid #eef0f3",
      fontSize: "13px", fontWeight: "600", color: "#344054",
      background: "#f9fafb"
    });
    head.appendChild(boardElement("span", { flex: "1 1 auto" }, title));
    head.appendChild(boardElement("span", { fontSize: "11px", fontWeight: "400", color: "#98a2b3" },
      "\u5171 " + text.length + " \u5b57\u7b26"));

    var closeButton = document.createElement("button");
    closeButton.textContent = "\u5173\u95ed";
    Object.assign(closeButton.style, {
      border: "1px solid #d0d5dd", background: "#ffffff", color: "#344054",
      borderRadius: "6px", padding: "3px 10px", fontSize: "12px", cursor: "pointer"
    });
    closeButton.addEventListener("click", function () { overlay.remove(); });
    head.appendChild(closeButton);

    var area = document.createElement("textarea");
    area.value = text;
    area.readOnly = true;
    area.spellcheck = false;
    Object.assign(area.style, {
      flex: "1 1 auto", minHeight: "320px",
      border: "0", outline: "0", padding: "12px 14px",
      fontFamily: "Consolas, 'Courier New', monospace",
      fontSize: "12px", lineHeight: "1.55", color: "#344054",
      background: "#fbfcfd", resize: "vertical", whiteSpace: "pre"
    });

    var foot = document.createElement("div");
    Object.assign(foot.style, {
      padding: "8px 16px", borderTop: "1px solid #eef0f3",
      fontSize: "11px", color: "#667085", background: "#f9fafb"
    });
    foot.textContent = "\u5185\u5bb9\u5df2\u5168\u9009\uff0c\u6309 Ctrl+C \u590d\u5236\uff0cEsc \u5173\u95ed";

    box.appendChild(head);
    box.appendChild(area);
    box.appendChild(foot);
    overlay.appendChild(box);
    document.documentElement.appendChild(overlay);

    overlay.addEventListener("click", function (event) {
      if (event.target === overlay) overlay.remove();
    });
    document.addEventListener("keydown", function onEscape(event) {
      if (event.key === "Escape") {
        overlay.remove();
        document.removeEventListener("keydown", onEscape);
      }
    });

    setTimeout(function () {
      area.focus();
      area.select();
    }, 30);
    return text;
  }

  async function openFallbackActivity(force, knownLink) {
    var day = todayKey();
    if (!force && GM_getValue(KEY_SUCCESS_DAY, "") === day) return;

    var link = knownLink || await waitForCommunitySignLink();
    var savedUrl = GM_getValue(KEY_LAST_ACTIVITY_URL, "");
    var url = link && link.href || savedUrl || CFG.fallbackActivityUrl;
    rememberActivityUrl(url);
    markAttempt(day);

    showTopToast("\u6b63\u5728\u4f7f\u7528\u517c\u5bb9\u6a21\u5f0f\u7b7e\u5230", "progress", 2200);
    var openedTab = openUrlInBackground(addAutoMarker(url));
    if (!openedTab) {
      clearAttempt();
      showTopToast("\u65e0\u6cd5\u6253\u5f00\u7b7e\u5230\u9875", "error", 6000);
      return;
    }
    watchFallbackResult(openedTab, day);
  }

  function openUrlInBackground(url) {
    try {
      if (typeof GM_openInTab === "function") {
        return GM_openInTab(url, { active: false, insert: true, setParent: true });
      }
    } catch (err) {
      log("background tab open failed", err);
    }
    return null;
  }

  function watchFallbackResult(tab, day) {
    if (typeof GM_addValueChangeListener !== "function") return;
    var successListenerId = GM_addValueChangeListener(KEY_SUCCESS_DAY, function (_name, _oldValue, newValue) {
      if (newValue !== day) return;
      removeValueListener(successListenerId);
      removeValueListener(eventListenerId);
      setCommunitySignedState();
      setTaskStatus("sign", "ok", "\u515c\u5e95\u9875\u7b7e\u5230\u6210\u529f");
      showTopToast("\u4eca\u65e5\u7b7e\u5230\u6210\u529f", "success", CFG.successToastMs);
      setTimeout(function () {
        try {
          if (tab && typeof tab.close === "function") tab.close();
        } catch (err) {
          log("opener could not close activity tab", err);
        }
      }, CFG.closeDelayMs);
    });
    var eventListenerId = GM_addValueChangeListener(KEY_ACTIVITY_EVENT, function (_name, _oldValue, newValue) {
      try {
        var event = JSON.parse(newValue || "{}");
        if (event.day !== day || event.status !== "failure") return;
        removeValueListener(successListenerId);
        removeValueListener(eventListenerId);
        setTaskStatus("sign", "fail", "\u7b7e\u5230\u672a\u5b8c\u6210\uff0c\u8bf7\u68c0\u67e5\u540e\u53f0\u7b7e\u5230\u9875");
        showTopToast("\u7b7e\u5230\u672a\u5b8c\u6210\uff0c\u8bf7\u68c0\u67e5\u540e\u53f0\u7b7e\u5230\u9875", "error", 8000);
      } catch (_err) {
        // Ignore unrelated or malformed cross-tab events.
      }
    });
    setTimeout(function () {
      removeValueListener(successListenerId);
      removeValueListener(eventListenerId);
    }, CFG.activityWaitMs + CFG.closeDelayMs + 10000);
  }

  function showTopToast(message, kind, duration) {
    var old = document.getElementById(TOAST_ID);
    if (old) old.remove();

    var toast = document.createElement("div");
    toast.id = TOAST_ID;
    toast.setAttribute("role", kind === "error" ? "alert" : "status");
    toast.setAttribute("aria-live", kind === "error" ? "assertive" : "polite");
    toast.textContent = (kind === "success" ? "\u2713 " : "") + message;

    var palette = kind === "error"
      ? { color: "#b42318", border: "#f4b8b2", background: "#fff7f6" }
      : kind === "progress"
        ? { color: "#344054", border: "#d0d5dd", background: "#ffffff" }
        : { color: "#176b35", border: "#a9dfba", background: "#f3fff6" };

    Object.assign(toast.style, {
      position: "fixed",
      top: "20px",
      left: "50%",
      transform: "translate(-50%, -8px)",
      zIndex: "2147483647",
      maxWidth: "calc(100vw - 32px)",
      boxSizing: "border-box",
      padding: "10px 16px",
      border: "1px solid " + palette.border,
      borderRadius: "6px",
      background: palette.background,
      color: palette.color,
      boxShadow: "0 6px 20px rgba(16, 24, 40, 0.16)",
      fontSize: "14px",
      fontWeight: "600",
      lineHeight: "20px",
      letterSpacing: "0",
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
      pointerEvents: "none",
      opacity: "0",
      transition: "opacity 160ms ease, transform 160ms ease"
    });
    document.documentElement.appendChild(toast);
    requestAnimationFrame(function () {
      toast.style.opacity = "1";
      toast.style.transform = "translate(-50%, 0)";
    });
    setTimeout(function () {
      toast.style.opacity = "0";
      toast.style.transform = "translate(-50%, -8px)";
      setTimeout(function () {
        if (toast.parentNode) toast.remove();
      }, 180);
    }, duration || 3000);
  }

  function waitForCommunitySignLink() {
    return new Promise(function (resolve) {
      var immediate = findCommunitySignLink();
      if (immediate) {
        resolve(immediate);
        return;
      }
      var started = Date.now();
      var timer = setInterval(function () {
        var link = findCommunitySignLink();
        if (link || Date.now() - started >= CFG.communityWaitMs) {
          clearInterval(timer);
          resolve(link || null);
        }
      }, CFG.communityRetryMs);
    });
  }

  function findCommunitySignLink(includeDecorated) {
    var links = Array.prototype.slice.call(document.querySelectorAll("a[href*='personal-act.wps.cn/rubik2/portal/']"));
    var exact = links.find(function (link) {
      return link.classList.contains("sign") && isVisible(link) && (includeDecorated || link.dataset.wpsAutoSigned !== "1");
    });
    if (exact) return exact;
    return links.find(function (link) {
      var text = ((link.innerText || link.textContent || "") + " " + (link.className || "")).trim();
      return RE_SIGN.test(text) && isVisible(link) && (includeDecorated || link.dataset.wpsAutoSigned !== "1");
    }) || null;
  }

  function autoRunActivity(autoOpened, force) {
    var day = todayKey();
    if (!force && GM_getValue(KEY_SUCCESS_DAY, "") === day) {
      if (autoOpened) closeCurrentTabSoon();
      return;
    }

    var state = {
      finished: false,
      startedAt: Date.now(),
      candidate: null,
      candidateSince: 0,
      clickAttempts: 0,
      lastClickAt: 0,
      interval: null,
      observer: null,
      tickQueued: false
    };

    function queueTick() {
      if (state.finished || state.tickQueued) return;
      state.tickQueued = true;
      setTimeout(function () {
        state.tickQueued = false;
        tick();
      }, 0);
    }

    function finishSuccess(reason) {
      if (state.finished) return;
      state.finished = true;
      cleanupActivityMonitor(state);
      GM_setValue(KEY_SUCCESS_DAY, day);
      clearAttempt();
      log("fallback sign-in confirmed", reason);
      setTaskStatus("sign", "ok", "\u7b7e\u5230\u6210\u529f");
      if (autoOpened) closeCurrentTabSoon();
    }

    function finishFailure() {
      if (state.finished) return;
      state.finished = true;
      cleanupActivityMonitor(state);
      clearAttempt();
      GM_setValue(KEY_ACTIVITY_EVENT, JSON.stringify({
        day: day,
        status: "failure",
        id: Date.now()
      }));
      setTaskStatus("sign", "fail", "\u6d3b\u52a8\u9875\u672a\u786e\u8ba4\u7b7e\u5230\u7ed3\u679c");
      notify("WPS sign-in was not confirmed", "The background page was left open for inspection.");
    }

    function tick() {
      if (state.finished) return;
      var successReason = getActivitySuccessReason(state.clickAttempts);
      if (successReason) {
        finishSuccess(successReason);
        return;
      }
      if (Date.now() - state.startedAt >= CFG.activityWaitMs) {
        finishFailure();
        return;
      }

      var button = findActivitySignButton();
      if (!button) {
        state.candidate = null;
        state.candidateSince = 0;
        return;
      }
      if (state.candidate !== button) {
        state.candidate = button;
        state.candidateSince = Date.now();
        return;
      }

      var ready = Date.now() - state.candidateSince >= CFG.buttonReadyDelayMs;
      var retryDue = Date.now() - state.lastClickAt >= CFG.clickRetryMs;
      if (!ready || !retryDue || state.clickAttempts >= CFG.maxClickAttempts) return;
      state.clickAttempts += 1;
      state.lastClickAt = Date.now();
      log("click fallback sign button; attempt", state.clickAttempts);
      clickElement(button);
    }

    state.interval = setInterval(tick, CFG.activityRetryMs);
    if (document.documentElement && typeof MutationObserver === "function") {
      state.observer = new MutationObserver(queueTick);
      state.observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "disabled", "aria-disabled", "style"]
      });
    }
    tick();
  }

  function findActivitySignButton() {
    var preferred = Array.prototype.slice.call(document.querySelectorAll(
      ".sign-opera-btn, .common-button[class*='sign'], button[class*='sign'], [role='button'][class*='sign']"
    )).filter(function (el) {
      return isVisible(el) && !isDisabled(el) && !RE_SUCCESS_BUTTON.test(normalizeText(el));
    });
    if (preferred.length) return preferred[0];

    var candidates = Array.prototype.slice.call(document.querySelectorAll("button,a,[role='button'],div,span"))
      .filter(function (el) {
        return RE_CLICK_SIGN.test(normalizeText(el)) && isVisible(el) && !isDisabled(el);
      })
      .sort(function (a, b) {
        return elementArea(a) - elementArea(b);
      });
    if (!candidates.length) return null;
    return findClickableAncestor(candidates[0]) || candidates[0];
  }

  function getActivitySuccessReason(clickAttempts) {
    var signControls = Array.prototype.slice.call(document.querySelectorAll(
      ".sign-opera-btn, .common-button[class*='sign'], button[class*='sign'], [role='button'][class*='sign']"
    ));
    var successfulControl = signControls.find(function (el) {
      return isVisible(el) && (RE_SUCCESS_BUTTON.test(normalizeText(el)) || RE_SUCCESS_NOTICE.test(normalizeText(el)));
    });
    if (successfulControl) return "sign control changed to a completed state";

    var notices = Array.prototype.slice.call(document.querySelectorAll(
      "[role='alert'], [role='dialog'], .el-message, .el-notification, .van-toast, .toast, .ant-message-notice, .modal, .dialog"
    ));
    var successNotice = notices.find(function (el) {
      return isVisible(el) && RE_SUCCESS_NOTICE.test(normalizeText(el));
    });
    if (successNotice) return "a visible success notice appeared";

    var shortStatus = Array.prototype.slice.call(document.querySelectorAll("div,span,p")).find(function (el) {
      var text = normalizeText(el);
      return text.length <= 20 && RE_SUCCESS_SHORT.test(text) && isVisible(el);
    });
    if (shortStatus) return "a completed sign-in status appeared";

    var disabledAfterClick = clickAttempts > 0 && signControls.find(function (el) {
      return isVisible(el) && isDisabled(el) && !RE_CLICK_SIGN.test(normalizeText(el));
    });
    return disabledAfterClick ? "the sign control became disabled after clicking" : "";
  }

  function clickElement(el) {
    try {
      el.scrollIntoView({ block: "center", inline: "center" });
      el.click();
    } catch (err) {
      log("sign button click failed", err);
    }
  }

  function findClickableAncestor(el) {
    var current = el;
    for (var depth = 0; current && depth < 4; depth += 1, current = current.parentElement) {
      if (current.matches("button,a,[role='button'],.sign-opera-btn,.common-button,[class*='btn']") && isVisible(current) && !isDisabled(current)) {
        return current;
      }
    }
    return null;
  }

  function cleanupActivityMonitor(state) {
    if (state.interval) clearInterval(state.interval);
    if (state.observer) state.observer.disconnect();
  }

  function closeCurrentTabSoon() {
    setTimeout(function () {
      try {
        window.close();
      } catch (err) {
        log("activity page could not close itself", err);
      }
    }, CFG.closeDelayMs);
  }

  function addAutoMarker(url) {
    try {
      var parsed = new URL(url, location.href);
      parsed.searchParams.set(AUTO_PARAM, "1");
      return parsed.href;
    } catch (_err) {
      return url;
    }
  }

  function rememberActivityUrl(url) {
    try {
      var parsed = new URL(url);
      if (parsed.hostname !== "personal-act.wps.cn" || !/^\/rubik2\/portal\//.test(parsed.pathname)) return;
      parsed.searchParams.delete(AUTO_PARAM);
      GM_setValue(KEY_LAST_ACTIVITY_URL, parsed.href);
    } catch (_err) {
      // Keep the last valid activity URL.
    }
  }

  function markAttempt(day) {
    GM_setValue(KEY_ATTEMPT_DAY, day);
    GM_setValue(KEY_ATTEMPT_TIME, Date.now());
  }

  function clearAttempt() {
    GM_setValue(KEY_ATTEMPT_DAY, "");
    GM_setValue(KEY_ATTEMPT_TIME, 0);
  }

  function removeValueListener(listenerId) {
    if (listenerId == null || typeof GM_removeValueChangeListener !== "function") return;
    try {
      GM_removeValueChangeListener(listenerId);
    } catch (_err) {
      // The listener may already have been removed with its page.
    }
  }

  function normalizeText(el) {
    return (el && (el.innerText || el.textContent) || "").replace(/\s+/g, "").trim();
  }

  function elementArea(el) {
    var rect = el.getBoundingClientRect();
    return rect.width * rect.height;
  }

  function isVisible(el) {
    if (!el) return false;
    var rect = el.getBoundingClientRect();
    var style = window.getComputedStyle(el);
    return rect.width > 0 && rect.height > 0 && style.display !== "none" &&
      style.visibility !== "hidden" && style.opacity !== "0" && style.pointerEvents !== "none";
  }

  function isDisabled(el) {
    return el.disabled === true || el.getAttribute("disabled") === "true" ||
      el.getAttribute("aria-disabled") === "true" || /\bdisabled\b/.test(String(el.className || ""));
  }

  function isCommunityPage() {
    return location.hostname === "bbs.wps.cn";
  }

  function isActivityPage() {
    return location.hostname === "personal-act.wps.cn" && /^\/rubik2\/portal\//.test(location.pathname);
  }

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function notify(title, text) {
    log(title, text || "");
    if (typeof GM_notification === "function") {
      GM_notification({ title: title, text: text || "", timeout: 5000 });
    }
  }

  function log() {
    var args = Array.prototype.slice.call(arguments);
    args.unshift(CFG.logPrefix);
    console.log.apply(console, args);
  }
})();
