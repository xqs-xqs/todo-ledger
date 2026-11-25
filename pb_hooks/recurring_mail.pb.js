/// <reference path="../pb_data/types.d.ts" />

// 周期事项的邮件提醒（M37）：服务器每分钟看一次，到了设置里的检查时间，
// 把今天是提醒日的周期事项发到设置里的邮箱，一天（一个检查时间）只发一次。电脑关着也能收到。
// 没配发信（后台 Settings → Mail settings 没开 SMTP）、开关关着、没填收件地址时什么都不做，
// 所以本机运行的那一份不会每分钟报错。逻辑在 recurring_mail.js。
// 后台 Settings → Crons 里能看到它（recurring_mail），点“运行”可以马上检查一次。

cronAdd("recurring_mail", "* * * * *", () => {
  require(`${__hooks}/recurring_mail.js`).run($app, new Date());
});
