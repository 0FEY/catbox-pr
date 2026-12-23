package local.catbox.workbench;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.IBinder;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

// 浮窗提词：稿子浮在别的 App（相机）上面，照着念。浮窗全透明，字是 80% 不透明的白字；竖屏占屏幕高的 60%（拖底下的控制条能上下挪），横屏占左半屏。
// 没有自动滚，手指拖着往下念。底下只有字号（A−、A+）和关闭（收起浮窗回猫窝）。字号记在本机；同一份稿子再浮出来接着上次念到的位置。
// 猫窝回到前台时自动收起（不盖在猫窝上），页面上再点一下浮出来。
public final class Prompter extends Service {
  static final String SHOW = "show";
  private static final String CHANNEL = "prompter";
  private static boolean running = false;

  private SharedPreferences prefs;
  private WindowManager wm;
  private LinearLayout box;
  private ScrollView scroll;
  private TextView text;
  private WindowManager.LayoutParams lp;
  private boolean shown = false;
  private float font;
  private String key = "";

  static boolean running() { return running; }

  static void show(Context c, String script, String title) {
    Intent i = new Intent(c, Prompter.class).setAction(SHOW).putExtra("text", script).putExtra("title", title);
    c.startForegroundService(i);
  }
  static void hide(Context c) {
    if (!running) return;
    c.stopService(new Intent(c, Prompter.class));
  }

  @Override public IBinder onBind(Intent i) { return null; }

  @Override public void onCreate() {
    super.onCreate();
    running = true;
    prefs = getSharedPreferences("prompter", MODE_PRIVATE);
    font = prefs.getFloat("font", 26f);
    wm = (WindowManager) getSystemService(WINDOW_SERVICE);
    foreground();
  }

  private void foreground() {
    NotificationManager nm = getSystemService(NotificationManager.class);
    if (nm.getNotificationChannel(CHANNEL) == null) {
      NotificationChannel ch = new NotificationChannel(CHANNEL, Saver.t("浮窗提词", "Floating prompter"), NotificationManager.IMPORTANCE_LOW);
      ch.enableVibration(false);
      ch.setSound(null, null);
      nm.createNotificationChannel(ch);
    }
    Intent back = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
    PendingIntent pi = PendingIntent.getActivity(this, 0, back, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    Notification n = new Notification.Builder(this, CHANNEL)
      .setSmallIcon(android.R.drawable.ic_menu_edit)
      .setContentTitle(Saver.t("提词中", "Prompter on"))
      .setContentText(Saver.t("点这里回猫窝", "Tap to go back to CatBox"))
      .setContentIntent(pi)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .build();
    if (Build.VERSION.SDK_INT >= 34) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
    else startForeground(7, n);
  }

  @Override public int onStartCommand(Intent intent, int flags, int id) {
    String act = intent == null ? null : intent.getAction();
    if (SHOW.equals(act)) {
      String s = intent.getStringExtra("text");
      if (s != null) setScript(s);
      attach();
    }
    return START_NOT_STICKY;
  }

  // 稿子换了就从头念；同一份接着上次的位置
  private void setScript(String s) {
    if (box == null) build();
    String k = Integer.toHexString(s.hashCode());
    if (!k.equals(key) || !s.contentEquals(text.getText())) {
      boolean same = k.equals(prefs.getString("key", ""));
      key = k;
      text.setText(s.trim().isEmpty() ? Saver.t("稿子是空的，回猫窝写好再来", "The script is empty. Go back to CatBox and write it.") : s);
      final int y = same ? prefs.getInt("pos", 0) : 0;
      prefs.edit().putString("key", k).apply();
      scroll.post(() -> scroll.scrollTo(0, y));
    }
  }

  private int dp(float v) { return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics())); }

  // 字和按钮都是 80% 不透明的白字，带一圈淡阴影；浮窗本身全透明，相机画面整个露出来
  private static final int INK = Color.argb(204, 255, 255, 255), HALO = Color.argb(204, 0, 0, 0);

  private TextView button(String label, View.OnClickListener fn) {
    TextView b = new TextView(this);
    b.setText(label);
    b.setTextColor(INK);
    b.setShadowLayer(4, 0, 1, HALO);
    b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
    b.setSingleLine(true);
    b.setGravity(Gravity.CENTER);
    b.setPadding(dp(16), dp(8), dp(16), dp(8));
    b.setOnClickListener(fn);
    return b;
  }

  private void build() {
    box = new LinearLayout(this);
    box.setOrientation(LinearLayout.VERTICAL);
    box.setBackgroundColor(Color.TRANSPARENT);

    scroll = new ScrollView(this);
    scroll.setVerticalScrollBarEnabled(false);
    scroll.setFillViewport(true);
    text = new TextView(this);
    text.setTextColor(INK);
    text.setTextSize(TypedValue.COMPLEX_UNIT_SP, font);
    text.setLineSpacing(0, 1.25f);
    text.setPadding(dp(18), dp(14), dp(18), dp(240));
    text.setShadowLayer(4, 0, 1, HALO);
    scroll.addView(text, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT));
    // 没有自动滚：手指拖着稿子往下念，松手记下念到哪
    scroll.setOnTouchListener((v, e) -> {
      int a = e.getActionMasked();
      if (a == MotionEvent.ACTION_UP || a == MotionEvent.ACTION_CANCEL) scroll.postDelayed(this::savePos, 400);
      return false;
    });
    box.addView(scroll, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

    // 底下只有字号和关闭；关闭＝收起浮窗回猫窝
    LinearLayout bar = new LinearLayout(this);
    bar.setOrientation(LinearLayout.HORIZONTAL);
    bar.setGravity(Gravity.CENTER_VERTICAL);
    bar.addView(button("A−", v -> setFont(font - 2)));
    bar.addView(button("A+", v -> setFont(font + 2)));
    View gap = new View(this);
    bar.addView(gap, new LinearLayout.LayoutParams(0, 1, 1f));
    bar.addView(button(Saver.t("关闭", "Close"), v -> backToCatbox()));
    // 竖屏时拖控制条整体上下挪
    bar.setOnTouchListener(new View.OnTouchListener() {
      float startY; int startPos;
      @Override public boolean onTouch(View v, MotionEvent e) {
        if (isLandscape() || lp == null) return false;
        if (e.getAction() == MotionEvent.ACTION_DOWN) { startY = e.getRawY(); startPos = lp.y; return true; }
        if (e.getAction() == MotionEvent.ACTION_MOVE) {
          int max = Math.max(0, screen().heightPixels - lp.height);
          lp.y = Math.max(0, Math.min(max, startPos + Math.round(e.getRawY() - startY)));
          if (shown) wm.updateViewLayout(box, lp);
          return true;
        }
        if (e.getAction() == MotionEvent.ACTION_UP) prefs.edit().putInt("y", lp.y).apply();
        return true;
      }
    });
    box.addView(bar, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
  }

  private DisplayMetrics screen() { return getResources().getDisplayMetrics(); }
  private boolean isLandscape() { return getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE; }

  private WindowManager.LayoutParams params() {
    DisplayMetrics m = screen();
    boolean land = isLandscape();
    WindowManager.LayoutParams p = new WindowManager.LayoutParams(
      land ? m.widthPixels / 2 : WindowManager.LayoutParams.MATCH_PARENT,
      land ? WindowManager.LayoutParams.MATCH_PARENT : Math.round(m.heightPixels * 0.6f),
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
      PixelFormat.TRANSLUCENT);
    p.gravity = Gravity.TOP | Gravity.START;
    p.x = 0;
    p.y = land ? 0 : Math.max(0, Math.min(prefs.getInt("y", 0), m.heightPixels - p.height));
    return p;
  }

  private void attach() {
    if (box == null) build();
    lp = params();
    if (shown) wm.updateViewLayout(box, lp);
    else { wm.addView(box, lp); shown = true; }
  }

  private void detach() {
    savePos();
    if (shown) { try { wm.removeView(box); } catch (Exception ignored) { /* 已经不在了 */ } shown = false; }
  }

  private void backToCatbox() {
    detach();
    startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT));
    stopSelf();
  }

  private void savePos() { if (scroll != null) prefs.edit().putInt("pos", scroll.getScrollY()).apply(); }

  private void setFont(float f) {
    font = Math.max(14f, Math.min(64f, f));
    text.setTextSize(TypedValue.COMPLEX_UNIT_SP, font);
    prefs.edit().putFloat("font", font).apply();
  }
  @Override public void onConfigurationChanged(Configuration c) {
    super.onConfigurationChanged(c);
    if (shown) attach();
  }

  @Override public void onDestroy() {
    detach();
    stopForeground(STOP_FOREGROUND_REMOVE);
    running = false;
    super.onDestroy();
  }
}
