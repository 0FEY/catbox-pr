package local.catbox.workbench;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.provider.Settings;
import android.webkit.CookieManager;

import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.concurrent.ExecutorService;

import javax.net.ssl.HttpsURLConnection;

// 安卓 App 无线原地升级：只从当前已配对的电脑下载正式签名 APK，校验 SHA-256 与包名一致，
// 再走系统 PackageInstaller 弹出系统安装确认（保留全部配对、数据与设置）。
final class Updater {
  static final String ACTION_INSTALL_RESULT = "local.catbox.workbench.INSTALL_RESULT";
  private static final long MAX_APK_BYTES = 100L * 1024 * 1024;

  private final Context ctx;
  private final ExecutorService pool;
  private final Handler main;
  private final Runnable onChange;

  private volatile String state = "idle";
  private volatile int progress = 0;
  private volatile String error = "";
  private volatile boolean busy = false;
  private volatile File pendingApk = null;

  Updater(Context ctx, ExecutorService pool, Handler main, Runnable onChange) {
    this.ctx = ctx.getApplicationContext();
    this.pool = pool;
    this.main = main;
    this.onChange = onChange;
  }

  boolean canInstall() {
    try { return ctx.getPackageManager().canRequestPackageInstalls(); }
    catch (Exception e) { return false; }
  }

  String stateJson() {
    JSONObject o = new JSONObject();
    try {
      o.put("state", state);
      o.put("progress", progress);
      o.put("error", error);
      o.put("canInstall", canInstall());
    } catch (Exception ignored) { }
    return o.toString();
  }

  void openPermission(Activity activity) {
    try {
      Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
      activity.startActivity(i);
    } catch (Exception e) {
      set("error", 0, Saver.t("打不开系统安装权限设置，请在系统设置里允许猫窝安装未知应用", "Couldn't open install permission settings"));
    }
  }

  // 用户去系统设置里允许安装未知应用后回到前台：如果安装包已经下好验过，直接弹出系统安装确认
  void onResume() {
    if ("need_permission".equals(state) && canInstall() && pendingApk != null && pendingApk.isFile()) {
      final File apk = pendingApk;
      pool.execute(() -> commitInstall(apk));
    } else {
      notifyChange();
    }
  }

  void start(final String url, final String expectedSha256, final String pin) {
    if (busy) return;
    if (url == null || (!url.startsWith("https://") && !url.startsWith("http://"))) {
      set("error", 0, Saver.t("安装包地址不对", "Invalid package URL"));
      return;
    }
    final String wantHash = expectedSha256 == null ? "" : expectedSha256.trim().toLowerCase(Locale.US);
    if (!wantHash.matches("[0-9a-f]{64}")) {
      set("error", 0, Saver.t("缺少安装包校验码", "Missing package checksum"));
      return;
    }
    busy = true;
    pendingApk = null;
    set("downloading", 0, "");
    pool.execute(() -> {
      File tmp = new File(ctx.getCacheDir(), "catbox-update.apk");
      HttpURLConnection c = null;
      try {
        if (tmp.exists()) tmp.delete();
        c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(120000);
        String cookie = CookieManager.getInstance().getCookie(url);
        if (cookie != null) c.setRequestProperty("Cookie", cookie);
        if (c instanceof HttpsURLConnection && pin != null && !pin.isEmpty()) Saver.pinned((HttpsURLConnection) c, pin);
        int code = c.getResponseCode();
        if (code < 200 || code >= 300) {
          throw new IllegalStateException(code == 404
            ? Saver.t("电脑上还没有打好安装包", "No APK ready on the computer")
            : Saver.t("下载失败（HTTP " + code + "）", "Download failed (HTTP " + code + ")"));
        }
        long total = c.getContentLengthLong();
        if (total > MAX_APK_BYTES) throw new IllegalStateException(Saver.t("安装包过大", "Package is too large"));
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        long done = 0;
        int lastPct = 0;
        try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(tmp)) {
          byte[] buf = new byte[64 * 1024];
          for (int n; (n = in.read(buf)) > 0; ) {
            done += n;
            if (done > MAX_APK_BYTES) throw new IllegalStateException(Saver.t("安装包过大", "Package is too large"));
            md.update(buf, 0, n);
            out.write(buf, 0, n);
            if (total > 0) {
              int pct = (int) Math.min(99, (done * 100) / total);
              if (pct >= lastPct + 5) { lastPct = pct; set("downloading", pct, ""); }
            }
          }
        }
        set("verifying", 100, "");
        String gotHash = hex(md.digest());
        if (!wantHash.equals(gotHash)) {
          tmp.delete();
          throw new IllegalStateException(Saver.t("安装包校验没通过，请重试", "Package checksum mismatch, please retry"));
        }
        PackageInfo info = ctx.getPackageManager().getPackageArchiveInfo(tmp.getAbsolutePath(), 0);
        if (info == null || !ctx.getPackageName().equals(info.packageName)) {
          tmp.delete();
          throw new IllegalStateException(Saver.t("安装包与当前应用不匹配，无法原地升级", "Package does not match this app"));
        }
        pendingApk = tmp;
        if (!canInstall()) {
          busy = false;
          set("need_permission", 100, Saver.t("请先允许猫窝安装未知应用，再继续更新", "Allow CatBox to install updates first"));
          return;
        }
        commitInstall(tmp);
      } catch (Exception e) {
        tmp.delete();
        busy = false;
        String msg = e.getMessage();
        if (msg == null || msg.isEmpty() || msg.contains("Exception") || msg.contains("java.")) {
          msg = Saver.t("下载或校验失败，请检查网络后重试", "Download failed, check connection and retry");
        }
        set("error", 0, msg);
      } finally {
        if (c != null) c.disconnect();
      }
    });
  }

  private void commitInstall(File apk) {
    busy = true;
    set("installing", 100, "");
    PackageInstaller.Session session = null;
    try {
      PackageInstaller pi = ctx.getPackageManager().getPackageInstaller();
      PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
      params.setAppPackageName(ctx.getPackageName());
      int sessionId = pi.createSession(params);
      session = pi.openSession(sessionId);
      try (InputStream in = new FileInputStream(apk); OutputStream out = session.openWrite("catbox-update.apk", 0, apk.length())) {
        byte[] buf = new byte[64 * 1024];
        for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
        session.fsync(out);
      }
      Intent callback = new Intent(ctx, MainActivity.class).setAction(ACTION_INSTALL_RESULT);
      int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
      PendingIntent pending = PendingIntent.getActivity(ctx, 2001, callback, flags);
      session.commit(pending.getIntentSender());
      session.close();
      session = null;
      apk.delete();
      pendingApk = null;
    } catch (Exception e) {
      if (session != null) try { session.abandon(); } catch (Exception ignored) { }
      busy = false;
      set("error", 0, Saver.t("准备安装失败，请重试", "Failed to start installation, please retry"));
    }
  }

  void onInstallResult(Activity activity, Intent intent) {
    int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
    if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
      Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
      if (confirm != null) {
        set("confirming", 100, "");
        try { activity.startActivity(confirm); }
        catch (Exception e) {
          busy = false;
          set("error", 0, Saver.t("打不开系统安装确认框，请重试", "Couldn't open system installer"));
        }
        return;
      }
    }
    busy = false;
    if (status == PackageInstaller.STATUS_SUCCESS) {
      set("done", 100, "");
    } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
      set("error", 0, Saver.t("已取消安装，可随时重试", "Installation cancelled"));
    } else if (status == PackageInstaller.STATUS_FAILURE_CONFLICT) {
      set("error", 0, Saver.t("签名与当前应用不一致，无法原地覆盖", "Signature conflict; cannot upgrade in place"));
    } else if (status == PackageInstaller.STATUS_FAILURE_STORAGE) {
      set("error", 0, Saver.t("手机存储空间不足，清理后再试", "Not enough storage space"));
    } else {
      set("error", 0, Saver.t("安装没成功，请重试", "Installation failed, please retry"));
    }
  }

  private void set(String st, int pct, String err) {
    state = st;
    progress = pct;
    error = err == null ? "" : err;
    notifyChange();
  }

  private void notifyChange() {
    main.post(onChange);
  }

  private static String hex(byte[] b) {
    StringBuilder sb = new StringBuilder(b.length * 2);
    for (byte x : b) sb.append(String.format(Locale.US, "%02x", x));
    return sb.toString();
  }
}
