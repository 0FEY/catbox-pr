package local.catbox.workbench;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.net.Uri;
import android.net.http.X509TrustManagerExtensions;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.MimeTypeMap;
import android.webkit.URLUtil;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.X509TrustManager;

// 把页面里的图片、下载链接存到手机：图片进相册「Pictures/CatBox」，别的文件进「下载」。
// 配过对的那台电脑：带上 WebView 里的登录凭据，局域网自签证书只认配对时记下的指纹；别的地址照系统证书、不带凭据。
final class Saver {
  // data: 地址整个在内存里，最多这么大；网上下的边下边写，不限
  static final long MAX = 200L * 1024 * 1024;

  static boolean zh() { return Locale.getDefault().getLanguage().startsWith("zh"); }
  static String t(String zh, String en) { return zh() ? zh : en; }

  static final class Saved { final String name; final boolean image, video; Saved(String n, boolean i, boolean v) { name = n; image = i; video = v; } }
  static final class Downloaded { final File file; final String mime; Downloaded(File f, String m) { file = f; mime = m; } }

  // 把 data: 或 http(s) 资源下载到指定本地目录（供系统分享面板等临时文件场景复用配对 Cookie 与自签证书指纹）
  static Downloaded downloadToDir(Context ctx, String url, String mime, String wantName, boolean ours, String pin, File dir) throws Exception {
    byte[] data = null;
    InputStream in = null;
    HttpURLConnection c = null;
    String type = mime == null ? "" : mime;
    String disposition = null;
    if (url.startsWith("data:")) {
      int comma = url.indexOf(',');
      if (comma < 0) throw new IllegalArgumentException("bad data url");
      String head = url.substring(5, comma), body = url.substring(comma + 1);
      if (type.isEmpty()) type = head.split(";")[0];
      data = head.endsWith(";base64") ? Base64.decode(body, Base64.DEFAULT) : percentBytes(body);
      if (data.length > MAX) throw new IllegalStateException("too large");
    } else if (url.startsWith("https://") || url.startsWith("http://")) {
      c = (HttpURLConnection) new URL(url).openConnection();
      c.setConnectTimeout(15000);
      c.setReadTimeout(120000);
      if (ours) {
        String cookie = CookieManager.getInstance().getCookie(url);
        if (cookie != null) c.setRequestProperty("Cookie", cookie);
        if (c instanceof HttpsURLConnection && pin != null && !pin.isEmpty()) pinned((HttpsURLConnection) c, pin);
      }
      int code = c.getResponseCode();
      if (code < 200 || code >= 300) { c.disconnect(); throw new IllegalStateException("HTTP " + code); }
      if (type.isEmpty() && c.getContentType() != null) type = c.getContentType().split(";")[0].trim();
      disposition = c.getHeaderField("Content-Disposition");
      in = c.getInputStream();
    } else {
      throw new IllegalArgumentException("unsupported url");
    }
    try {
      if (type.isEmpty()) type = "application/octet-stream";
      String name = (wantName != null && !wantName.trim().isEmpty()) ? wantName.trim() : URLUtil.guessFileName(url.startsWith("data:") ? "" : url, disposition, type);
      if (name == null || name.isEmpty() || name.equals("downloadfile.bin")) {
        String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(type);
        name = "catbox-" + new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date()) + (ext != null ? "." + ext : "");
      }
      name = name.replaceAll("[/\\\\:*?\"<>|]", "_");
      if (!dir.exists()) dir.mkdirs();
      File outFile = new File(dir, System.currentTimeMillis() + "-" + name);
      try (FileOutputStream out = new FileOutputStream(outFile)) {
        if (data != null) out.write(data);
        else {
          byte[] buf = new byte[128 * 1024];
          long total = 0;
          for (int n; (n = in.read(buf)) > 0; ) {
            total += n;
            if (total > MAX) throw new IllegalStateException("too large");
            out.write(buf, 0, n);
          }
        }
      } catch (Exception e) { outFile.delete(); throw e; }
      return new Downloaded(outFile, type);
    } finally {
      if (in != null) try { in.close(); } catch (Exception ignored) { }
      if (c != null) c.disconnect();
    }
  }

  // data: 地址里不是 base64 的那种：按百分号逐字节解。「+」照原样（URLDecoder 会把它当成空格），%FF 这类不成 UTF-8 的字节也原样保留
  static byte[] percentBytes(String s) {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    for (int i = 0; i < s.length(); ) {
      int h, l;
      if (s.charAt(i) == '%' && i + 2 < s.length() && (h = Character.digit(s.charAt(i + 1), 16)) >= 0 && (l = Character.digit(s.charAt(i + 2), 16)) >= 0) { out.write(h * 16 + l); i += 3; continue; }
      int j = s.indexOf('%', i + 1);
      if (j < 0) j = s.length();
      byte[] b = s.substring(i, j).getBytes(StandardCharsets.UTF_8);
      out.write(b, 0, b.length);
      i = j;
    }
    return out.toByteArray();
  }

  // ours：这个地址是不是配过对的那台电脑（同源才带凭据、才认指纹）。
  // 图片进相册「Pictures/CatBox」，视频进相册「Movies/CatBox」（发布用的 App 都从相册里挑视频），别的进「下载」；网上下的边下边写，不整个读进内存，大视频也存得下
  static Saved save(Context ctx, String url, String mime, String disposition, boolean ours, String pin) throws Exception {
    byte[] data = null;
    InputStream in = null;
    HttpURLConnection c = null;
    String type = mime == null ? "" : mime;
    if (url.startsWith("data:")) {
      int comma = url.indexOf(',');
      if (comma < 0) throw new IllegalArgumentException("bad data url");
      String head = url.substring(5, comma), body = url.substring(comma + 1);
      if (type.isEmpty()) type = head.split(";")[0];
      data = head.endsWith(";base64") ? Base64.decode(body, Base64.DEFAULT) : percentBytes(body);
      if (data.length > MAX) throw new IllegalStateException("too large");
    } else if (url.startsWith("https://") || url.startsWith("http://")) {
      c = (HttpURLConnection) new URL(url).openConnection();
      c.setConnectTimeout(15000);
      c.setReadTimeout(120000);
      if (ours) {
        String cookie = CookieManager.getInstance().getCookie(url);
        if (cookie != null) c.setRequestProperty("Cookie", cookie);
        if (c instanceof HttpsURLConnection && pin != null && !pin.isEmpty()) pinned((HttpsURLConnection) c, pin);
      }
      int code = c.getResponseCode();
      if (code < 200 || code >= 300) { c.disconnect(); throw new IllegalStateException("HTTP " + code); }
      if (type.isEmpty() && c.getContentType() != null) type = c.getContentType().split(";")[0].trim();
      if (disposition == null || disposition.isEmpty()) disposition = c.getHeaderField("Content-Disposition");
      in = c.getInputStream();
    } else {
      throw new IllegalArgumentException("unsupported url");
    }
    try {
      if (type.isEmpty()) type = "application/octet-stream";
      String name = URLUtil.guessFileName(url.startsWith("data:") ? "" : url, disposition, type);
      if (name == null || name.isEmpty() || name.equals("downloadfile.bin")) {
        String ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(type);
        name = "catbox-" + new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date()) + (ext != null ? "." + ext : "");
      }
      boolean image = type.startsWith("image/"), video = type.startsWith("video/");
      ContentResolver cr = ctx.getContentResolver();
      ContentValues v = new ContentValues();
      v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
      v.put(MediaStore.MediaColumns.MIME_TYPE, type);
      v.put(MediaStore.MediaColumns.RELATIVE_PATH, image ? Environment.DIRECTORY_PICTURES + "/CatBox" : video ? Environment.DIRECTORY_MOVIES + "/CatBox" : Environment.DIRECTORY_DOWNLOADS);
      v.put(MediaStore.MediaColumns.IS_PENDING, 1);
      Uri where = image ? MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        : video ? MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
        : MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
      Uri item = cr.insert(where, v);
      if (item == null) throw new IllegalStateException("insert failed");
      try (OutputStream out = cr.openOutputStream(item)) {
        if (data != null) out.write(data);
        else { byte[] buf = new byte[256 * 1024]; for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n); }
      } catch (Exception e) { cr.delete(item, null, null); throw e; }
      ContentValues done = new ContentValues();
      done.put(MediaStore.MediaColumns.IS_PENDING, 0);
      cr.update(item, done, null, null);
      return new Saved(name, image, video);
    } finally {
      if (in != null) try { in.close(); } catch (Exception ignored) { }
      if (c != null) c.disconnect();
    }
  }

  // 系统证书认的照认；不认的只有指纹等于配对时记下的那一张才认（跟 WebView 的 onReceivedSslError 一个规矩）
  static void pinned(HttpsURLConnection c, String pin) throws Exception {
    TrustManagerFactory f = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
    f.init((KeyStore) null);
    X509TrustManager sys = null;
    for (TrustManager m : f.getTrustManagers()) if (m instanceof X509TrustManager) sys = (X509TrustManager) m;
    final X509TrustManager base = sys;
    // 网络安全配置分了域名（本机回环单独放行 http），系统就只收带主机名的校验，不带的一律抛错：正规证书（Tailscale 这类）也会被拒
    final X509TrustManagerExtensions byHost = new X509TrustManagerExtensions(sys);
    final String host = c.getURL().getHost();
    final boolean[] byPin = { false };
    X509TrustManager tm = new X509TrustManager() {
      @Override public void checkClientTrusted(X509Certificate[] chain, String auth) throws java.security.cert.CertificateException { base.checkClientTrusted(chain, auth); }
      @Override public void checkServerTrusted(X509Certificate[] chain, String auth) throws java.security.cert.CertificateException {
        try { byHost.checkServerTrusted(chain, auth, host); }
        catch (java.security.cert.CertificateException e) {
          if (chain == null || chain.length == 0 || !pin.equalsIgnoreCase(sha256(chain[0]))) throw e;
          byPin[0] = true;
        }
      }
      @Override public X509Certificate[] getAcceptedIssuers() { return base.getAcceptedIssuers(); }
    };
    SSLContext ssl = SSLContext.getInstance("TLS");
    ssl.init(null, new TrustManager[] { tm }, null);
    c.setSSLSocketFactory(ssl.getSocketFactory());
    final HostnameVerifier sysHost = HttpsURLConnection.getDefaultHostnameVerifier();
    c.setHostnameVerifier((name, session) -> byPin[0] || sysHost.verify(name, session));
  }

  static String sha256(X509Certificate cert) {
    try {
      byte[] d = MessageDigest.getInstance("SHA-256").digest(cert.getEncoded());
      StringBuilder sb = new StringBuilder();
      for (byte b : d) sb.append(String.format("%02x", b));
      return sb.toString();
    } catch (Exception e) { return ""; }
  }
}
