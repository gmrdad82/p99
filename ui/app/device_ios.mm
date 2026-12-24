#include "device.h"

#include <QtCore/QPointer>

#import <UIKit/UIKit.h>

@interface P99Device : NSObject {
@public
    QPointer<Device> device;
    NSHashTable* scenes;
}
- (void)read;
- (void)come:(NSNotification*)note;
@end

@implementation P99Device
- (UIWindowScene*)scene
{
    for (UIScene* scene in UIApplication.sharedApplication.connectedScenes) {
        if (![scene isKindOfClass:UIWindowScene.class])
            continue;
        if (![scenes containsObject:scene]) {
            [scenes addObject:scene];
            __weak P99Device* me = self;
            [(UIWindowScene*)scene registerForTraitChanges:@[ UITraitUserInterfaceStyle.class, UITraitPreferredContentSizeCategory.class ]
                                               withHandler:^(id<UITraitEnvironment>, UITraitCollection*) {
                                                   if (UIApplication.sharedApplication.applicationState != UIApplicationStateBackground)
                                                       [me read];
                                               }];
        }
        return (UIWindowScene*)scene;
    }
    return nil;
}

- (void)read
{
    if (!device)
        return;
    UIWindowScene* scene = [self scene];
    UITraitCollection* traits = scene ? scene.traitCollection : UIScreen.mainScreen.traitCollection;
    device->takeDark(traits.userInterfaceStyle == UIUserInterfaceStyleDark);
    UITraitCollection* size = [UITraitCollection traitCollectionWithPreferredContentSizeCategory:UIApplication.sharedApplication.preferredContentSizeCategory];
    device->takeTextScale([UIFont preferredFontForTextStyle:UIFontTextStyleBody compatibleWithTraitCollection:size].pointSize / 17.0);
    device->takeStillMotion(UIAccessibilityIsReduceMotionEnabled());
}

- (void)come:(NSNotification*)note
{
    Q_UNUSED(note);
    [self read];
}
@end

static P99Device* theSide = nil;

void Device::watch()
{
    theSide = [[P99Device alloc] init];
    theSide->device = this;
    theSide->scenes = [NSHashTable weakObjectsHashTable];
    for (NSNotificationName name in @[
             UIApplicationWillEnterForegroundNotification, UIApplicationDidBecomeActiveNotification, UISceneDidActivateNotification,
             UIContentSizeCategoryDidChangeNotification, UIAccessibilityReduceMotionStatusDidChangeNotification
         ])
        [NSNotificationCenter.defaultCenter addObserver:theSide selector:@selector(come:) name:name object:nil];
    [theSide read];
}

void Device::unwatch()
{
    if (theSide)
        [NSNotificationCenter.defaultCenter removeObserver:theSide];
    theSide = nil;
}
