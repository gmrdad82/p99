#include "push.h"

#include <QtCore/QDebug>
#include <QtCore/QMetaObject>

#import <UIKit/UIKit.h>
#import <UserNotifications/UserNotifications.h>

#ifndef P99_APS_ENVIRONMENT
#define P99_APS_ENVIRONMENT "sandbox"
#endif

static Push* thePush = nullptr;
static NSString* const P99OpenAction = @"p99.open";

static void tellOpened(NSDictionary* info)
{
    id link = info[@"link"];
    if (!thePush || ![link isKindOfClass:[NSString class]] || ![(NSString*)link hasPrefix:@"p99://card/"])
        return;
    const QString text = QString::fromNSString((NSString*)link);
    QMetaObject::invokeMethod(thePush, [text] { if (thePush) emit thePush->opened(text); }, Qt::QueuedConnection);
}

@interface P99NoticeDelegate : NSObject <UNUserNotificationCenterDelegate>
@end

@implementation P99NoticeDelegate
- (void)userNotificationCenter:(UNUserNotificationCenter*)center
       willPresentNotification:(UNNotification*)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completionHandler
{
    completionHandler(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionList);
}

- (void)userNotificationCenter:(UNUserNotificationCenter*)center
    didReceiveNotificationResponse:(UNNotificationResponse*)response
             withCompletionHandler:(void (^)(void))completionHandler
{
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
    const QString model = QString::fromNSString(UIDevice.currentDevice.model);
    const QString environment = QStringLiteral(P99_APS_ENVIRONMENT);
    if (thePush)
        QMetaObject::invokeMethod(thePush, [hex, environment, model] { if (thePush) emit thePush->tokenArrived(hex, environment, model); }, Qt::QueuedConnection);
}

- (void)application:(UIApplication*)application didFailToRegisterForRemoteNotificationsWithError:(NSError*)error
{
    qWarning("push: the system gave no device token: %s", error.localizedDescription.UTF8String);
}
@end

static P99NoticeDelegate* theDelegate = nil;

static NSSet<UNNotificationCategory*>* p99Categories()
{
    UNNotificationAction* open = [UNNotificationAction actionWithIdentifier:P99OpenAction title:@"Open" options:UNNotificationActionOptionForeground];
    NSArray<NSString*>* kinds = @[ @"p99.mention", @"p99.reply", @"p99.assigned", @"p99.reaction", @"p99.update", @"p99.due", @"p99.report" ];
    NSMutableSet<UNNotificationCategory*>* out = [NSMutableSet set];
    for (NSString* kind in kinds)
        [out addObject:[UNNotificationCategory categoryWithIdentifier:kind actions:@[ open ] intentIdentifiers:@[] options:UNNotificationCategoryOptionNone]];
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
    [center requestAuthorizationWithOptions:(UNAuthorizationOptionAlert)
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
