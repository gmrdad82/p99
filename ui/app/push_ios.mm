#include "push.h"

#include <QtCore/QDebug>
#include <QtCore/QJsonDocument>
#include <QtCore/QJsonObject>
#include <QtCore/QMetaObject>

#import <UIKit/UIKit.h>
#import <UserNotifications/UserNotifications.h>

#ifndef P99_APS_ENVIRONMENT
#define P99_APS_ENVIRONMENT "sandbox"
#endif

static Push* thePush = nullptr;
static NSString* const P99OpenAction = @"p99.open";
static NSString* const P99ReadAction = @"p99.read";
static NSString* const P99TokenKey = @"p99.push.token";

static void forgetThread(NSString* tag, NSNumber* until = nil)
{
    if (![tag isKindOfClass:[NSString class]] || tag.length == 0)
        return;
    UNUserNotificationCenter* center = UNUserNotificationCenter.currentNotificationCenter;
    [center getDeliveredNotificationsWithCompletionHandler:^(NSArray<UNNotification*>* shown) {
        NSMutableArray<NSString*>* gone = [NSMutableArray array];
        for (UNNotification* n in shown)
            if ([n.request.content.threadIdentifier isEqualToString:tag] && !(until && [n.request.content.userInfo[@"at"] isKindOfClass:[NSNumber class]] && [(NSNumber*)n.request.content.userInfo[@"at"] longLongValue] > until.longLongValue))
                [gone addObject:n.request.identifier];
        if (gone.count > 0)
            [center removeDeliveredNotificationsWithIdentifiers:gone];
    }];
}

static void setBadge(NSInteger count)
{
    [UNUserNotificationCenter.currentNotificationCenter setBadgeCount:MAX(0, count) withCompletionHandler:^(NSError* error) {
        if (error)
            qWarning("push: the badge stays: %s", error.localizedDescription.UTF8String);
    }];
}

static void markRead(NSDictionary* info, void (^done)(void))
{
    id url = info[@"read_url"], token = info[@"read"], key = info[@"key"];
    NSString* device = [NSUserDefaults.standardUserDefaults stringForKey:P99TokenKey];
    if (![url isKindOfClass:[NSString class]] || ![(NSString*)url hasPrefix:@"https://"] || ![token isKindOfClass:[NSString class]] || ![key isKindOfClass:[NSString class]] || device.length == 0) {
        done();
        return;
    }
    NSMutableURLRequest* ask = [NSMutableURLRequest requestWithURL:[NSURL URLWithString:(NSString*)url] cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:20];
    ask.HTTPMethod = @"POST";
    [ask setValue:@"application/json" forHTTPHeaderField:@"content-type"];
    ask.HTTPBody = [NSJSONSerialization dataWithJSONObject:@{ @"key" : key, @"token" : token, @"device" : device } options:0 error:nil];
    __block UIBackgroundTaskIdentifier held = [UIApplication.sharedApplication beginBackgroundTaskWithName:@"p99.read" expirationHandler:^{
        [UIApplication.sharedApplication endBackgroundTask:held];
        held = UIBackgroundTaskInvalid;
    }];
    NSURLSession* session = [NSURLSession sessionWithConfiguration:NSURLSessionConfiguration.ephemeralSessionConfiguration];
    [[session dataTaskWithRequest:ask completionHandler:^(NSData* data, NSURLResponse* response, NSError* error) {
        NSInteger status = [response isKindOfClass:[NSHTTPURLResponse class]] ? ((NSHTTPURLResponse*)response).statusCode : 0;
        if (status == 200 && data) {
            id answer = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
            id badge = [answer isKindOfClass:[NSDictionary class]] ? answer[@"badge"] : nil;
            if ([badge isKindOfClass:[NSNumber class]])
                setBadge([(NSNumber*)badge integerValue]);
        } else {
            qWarning("push: Mark as read answered %ld", (long)status);
        }
        [session finishTasksAndInvalidate];
        dispatch_async(dispatch_get_main_queue(), ^{
            done();
            if (held != UIBackgroundTaskInvalid)
                [UIApplication.sharedApplication endBackgroundTask:held];
        });
    }] resume];
}

static void tellOpened(NSDictionary* info)
{
    id link = info[@"link"];
    if (!thePush || ![link isKindOfClass:[NSString class]] || ![(NSString*)link hasPrefix:@"p99://card/"])
        return;
    const QString text = QString::fromNSString((NSString*)link);
    QMetaObject::invokeMethod(thePush, [text] { if (thePush) emit thePush->opened(text); }, Qt::QueuedConnection);
}

static BOOL tellChallenge(NSDictionary* info)
{
    if (![info[@"type"] isEqual:@"prove"])
        return NO;
    id challenge = info[@"challenge"];
    if (thePush && [challenge isKindOfClass:[NSString class]] && ((NSString*)challenge).length == 43) {
        const QString text = QString::fromNSString((NSString*)challenge);
        QMetaObject::invokeMethod(thePush, [text] { if (thePush) emit thePush->challengeArrived(text); }, Qt::QueuedConnection);
    }
    return YES;
}

@interface P99NoticeDelegate : NSObject <UNUserNotificationCenterDelegate>
@end

@implementation P99NoticeDelegate
- (void)userNotificationCenter:(UNUserNotificationCenter*)center
       willPresentNotification:(UNNotification*)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completionHandler
{
    if (tellChallenge(notification.request.content.userInfo)) {
        completionHandler(UNNotificationPresentationOptionNone);
        return;
    }
    completionHandler(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionList | UNNotificationPresentationOptionBadge);
}

- (void)userNotificationCenter:(UNUserNotificationCenter*)center
    didReceiveNotificationResponse:(UNNotificationResponse*)response
             withCompletionHandler:(void (^)(void))completionHandler
{
    if ([response.actionIdentifier isEqualToString:P99ReadAction]) {
        forgetThread(response.notification.request.content.threadIdentifier);
        markRead(response.notification.request.content.userInfo, completionHandler);
        return;
    }
    if ([response.actionIdentifier isEqualToString:UNNotificationDefaultActionIdentifier] || [response.actionIdentifier isEqualToString:P99OpenAction])
        tellOpened(response.notification.request.content.userInfo);
    completionHandler();
}
@end

@interface QIOSApplicationDelegate : UIResponder <UIApplicationDelegate>
@end

@interface QIOSApplicationDelegate (P99Push)
@end

@implementation QIOSApplicationDelegate (P99Push)
- (void)application:(UIApplication*)application didRegisterForRemoteNotificationsWithDeviceToken:(NSData*)deviceToken
{
    const unsigned char* bytes = static_cast<const unsigned char*>(deviceToken.bytes);
    QString hex;
    for (NSUInteger i = 0; i < deviceToken.length; ++i)
        hex += QStringLiteral("%1").arg(bytes[i], 2, 16, QLatin1Char('0'));
    [NSUserDefaults.standardUserDefaults setObject:hex.toNSString() forKey:P99TokenKey];
    const QString model = QString::fromNSString(UIDevice.currentDevice.model);
    const QString environment = QStringLiteral(P99_APS_ENVIRONMENT);
    if (thePush)
        QMetaObject::invokeMethod(thePush, [hex, environment, model] { if (thePush) emit thePush->tokenArrived(hex, environment, model); }, Qt::QueuedConnection);
}

- (void)application:(UIApplication*)application didReceiveRemoteNotification:(NSDictionary*)info fetchCompletionHandler:(void (^)(UIBackgroundFetchResult))completionHandler
{
    if (tellChallenge(info)) {
        completionHandler(UIBackgroundFetchResultNewData);
        return;
    }
    if (![info[@"type"] isEqual:@"read"]) {
        completionHandler(UIBackgroundFetchResultNoData);
        return;
    }
    forgetThread(info[@"tag"], [info[@"at"] isKindOfClass:[NSNumber class]] ? info[@"at"] : nil);
    completionHandler(UIBackgroundFetchResultNewData);
}

- (void)application:(UIApplication*)application didFailToRegisterForRemoteNotificationsWithError:(NSError*)error
{
    qWarning("push: the system gave no device token: %s", error.localizedDescription.UTF8String);
}
@end

static P99NoticeDelegate* theDelegate = nil;

static NSSet<UNNotificationCategory*>* p99Categories()
{
    UNNotificationAction* open = [UNNotificationAction actionWithIdentifier:P99OpenAction title:@"Open" options:UNNotificationActionOptionForeground
                                                                       icon:[UNNotificationActionIcon iconWithSystemImageName:@"arrow.up.forward.app"]];
    UNNotificationAction* read = [UNNotificationAction actionWithIdentifier:P99ReadAction title:@"Mark as read" options:UNNotificationActionOptionNone
                                                                       icon:[UNNotificationActionIcon iconWithSystemImageName:@"checkmark.circle"]];
    NSArray<NSString*>* kinds = @[ @"p99.mention", @"p99.reply", @"p99.assigned", @"p99.reaction", @"p99.update", @"p99.due", @"p99.report" ];
    NSMutableSet<UNNotificationCategory*>* out = [NSMutableSet set];
    for (NSString* kind in kinds)
        [out addObject:[UNNotificationCategory categoryWithIdentifier:kind actions:@[ read, open ] intentIdentifiers:@[ @"INSendMessageIntent" ] options:UNNotificationCategoryOptionNone]];
    return out;
}

Push::Push(QObject* parent)
    : QObject(parent)
{
    thePush = this;
    theDelegate = [[P99NoticeDelegate alloc] init];
    UNUserNotificationCenter.currentNotificationCenter.delegate = theDelegate;
    [UNUserNotificationCenter.currentNotificationCenter setNotificationCategories:p99Categories()];
}

Push::~Push()
{
    if (thePush == this)
        thePush = nullptr;
}

void Push::ask()
{
    UNUserNotificationCenter* center = UNUserNotificationCenter.currentNotificationCenter;
    [center requestAuthorizationWithOptions:(UNAuthorizationOptionAlert | UNAuthorizationOptionBadge)
                          completionHandler:^(BOOL granted, NSError* error) {
                              if (error)
                                  qWarning("push: %s", error.localizedDescription.UTF8String);
                              if (!granted)
                                  return;
                              dispatch_async(dispatch_get_main_queue(), ^{
                                  [UIApplication.sharedApplication registerForRemoteNotifications];
                              });
                          }];
}

void Push::badge(const QString& counts)
{
    const QJsonObject all = QJsonDocument::fromJson(counts.toUtf8()).object();
    NSInteger total = 0;
    for (auto it = all.begin(); it != all.end(); ++it)
        total += qMax(0, it.value().toInt());
    setBadge(total);
}

void Push::seen(const QString& space, const QString& key)
{
    if (key.isEmpty())
        return;
    if (!space.isEmpty())
        forgetThread((space + QLatin1Char('/') + key).toNSString());
    forgetThread(key.toNSString());
}
