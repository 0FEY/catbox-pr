package local.catbox.workbench;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.util.List;
import java.util.Locale;

// 极简本地文件共享 ContentProvider（零外部依赖）：仅暴露 cacheDir/camera 与 cacheDir/share 下的临时文件，
// 供系统相机写入全分辨率原图（EXTRA_OUTPUT）以及系统分享面板读取图片/PDF 文件（EXTRA_STREAM）。
public class ShareFiles extends ContentProvider {
  public static final String DIR_CAMERA = "camera";
  public static final String DIR_SHARE = "share";

  public static String authority(Context ctx) {
    return ctx.getPackageName() + ".files";
  }

  public static File subDir(Context ctx, String bucket) {
    File dir = new File(ctx.getCacheDir(), bucket);
    if (!dir.exists()) dir.mkdirs();
    return dir;
  }

  public static Uri uriFor(Context ctx, String bucket, File file) {
    return new Uri.Builder()
      .scheme("content")
      .authority(authority(ctx))
      .appendPath(bucket)
      .appendPath(file.getName())
      .build();
  }

  public static void cleanupOld(Context ctx) {
    long cutoff = System.currentTimeMillis() - 24L * 3600L * 1000L;
    for (String b : new String[] { DIR_CAMERA, DIR_SHARE }) {
      File dir = new File(ctx.getCacheDir(), b);
      File[] files = dir.listFiles();
      if (files == null) continue;
      for (File f : files) {
        if (f.isFile() && f.lastModified() < cutoff) f.delete();
      }
    }
  }

  private File resolve(Uri uri) throws FileNotFoundException {
    Context ctx = getContext();
    if (ctx == null || uri == null) throw new FileNotFoundException("no context");
    List<String> segs = uri.getPathSegments();
    if (segs == null || segs.size() != 2) throw new FileNotFoundException("bad path");
    String bucket = segs.get(0), name = segs.get(1);
    if (!DIR_CAMERA.equals(bucket) && !DIR_SHARE.equals(bucket)) throw new FileNotFoundException("bad bucket");
    if (name == null || name.isEmpty() || name.contains("/") || name.contains("\\") || "..".equals(name)) {
      throw new FileNotFoundException("bad name");
    }
    File base = subDir(ctx, bucket);
    File target = new File(base, name);
    try {
      String basePath = base.getCanonicalPath();
      String targetPath = target.getCanonicalPath();
      if (!targetPath.startsWith(basePath + File.separator)) throw new FileNotFoundException("escape");
    } catch (IOException e) {
      throw new FileNotFoundException("io");
    }
    return target;
  }

  @Override public boolean onCreate() { return true; }

  @Override public Cursor query(Uri uri, String[] projection, String sel, String[] selArgs, String sort) {
    File f;
    try { f = resolve(uri); } catch (FileNotFoundException e) { return null; }
    String[] cols = (projection != null && projection.length > 0)
      ? projection
      : new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
    MatrixCursor cur = new MatrixCursor(cols, 1);
    Object[] row = new Object[cols.length];
    for (int i = 0; i < cols.length; i++) {
      if (OpenableColumns.DISPLAY_NAME.equals(cols[i])) row[i] = f.getName();
      else if (OpenableColumns.SIZE.equals(cols[i])) row[i] = f.exists() ? f.length() : 0L;
    }
    cur.addRow(row);
    return cur;
  }

  @Override public String getType(Uri uri) {
    String name = uri != null ? uri.getLastPathSegment() : null;
    if (name == null) return "application/octet-stream";
    String low = name.toLowerCase(Locale.ROOT);
    if (low.endsWith(".jpg") || low.endsWith(".jpeg")) return "image/jpeg";
    if (low.endsWith(".png")) return "image/png";
    if (low.endsWith(".webp")) return "image/webp";
    if (low.endsWith(".gif")) return "image/gif";
    if (low.endsWith(".pdf")) return "application/pdf";
    if (low.endsWith(".mp4")) return "video/mp4";
    if (low.endsWith(".m4a") || low.endsWith(".mp3")) return "audio/mpeg";
    if (low.endsWith(".txt") || low.endsWith(".md")) return "text/plain";
    return "application/octet-stream";
  }

  @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
    File f = resolve(uri);
    List<String> segs = uri.getPathSegments();
    boolean write = mode != null && (mode.contains("w") || mode.contains("t"));
    if (write && !DIR_CAMERA.equals(segs.get(0))) throw new SecurityException("read-only");
    if (write) {
      File parent = f.getParentFile();
      if (parent != null && !parent.exists()) parent.mkdirs();
    }
    return ParcelFileDescriptor.open(f, ParcelFileDescriptor.parseMode(mode == null ? "r" : mode));
  }

  @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
  @Override public int delete(Uri uri, String sel, String[] selArgs) { throw new UnsupportedOperationException(); }
  @Override public int update(Uri uri, ContentValues values, String sel, String[] selArgs) { throw new UnsupportedOperationException(); }
}
