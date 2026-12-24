#include "device.h"

#include <QtCore/QPointer>

#import <AppKit/AppKit.h>

@interface P99Device : NSObject {
@public
    QPointer<Device> device;
}
- (void)read;
- (void)come:(NSNotification*)note;
@end

@implementation P99Device
- (void)read
{
    if (!device)
        return;
    CFPreferencesAppSynchronize(kCFPreferencesAnyApplication);
    NSString* style = [NSUserDefaults.standardUserDefaults stringForKey:@"AppleInterfaceStyle"];
    device->takeDark([style isEqualToString:@"Dark"]);
    device->takeStillMotion(NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion);
    device->takeTextScale([NSFont preferredFontForTextStyle:NSFontTextStyleBody options:@{}].pointSize / 13.0);
}

- (void)come:(NSNotification*)note
{
    Q_UNUSED(note);
    [self read];
    [self performSelector:@selector(read) withObject:nil afterDelay:0.3];
}
@end

static P99Device* theSide = nil;

void Device::watch()
{
    theSide = [[P99Device alloc] init];
    theSide->device = this;
    [NSDistributedNotificationCenter.defaultCenter addObserver:theSide selector:@selector(come:) name:@"AppleInterfaceThemeChangedNotification" object:nil
                                            suspensionBehavior:NSNotificationSuspensionBehaviorDeliverImmediately];
    [NSWorkspace.sharedWorkspace.notificationCenter addObserver:theSide selector:@selector(come:) name:NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification object:nil];
    [NSNotificationCenter.defaultCenter addObserver:theSide selector:@selector(come:) name:NSApplicationDidBecomeActiveNotification object:nil];
    [theSide read];
}

void Device::unwatch()
{
    if (!theSide)
        return;
    [NSObject cancelPreviousPerformRequestsWithTarget:theSide];
    [NSDistributedNotificationCenter.defaultCenter removeObserver:theSide];
    [NSWorkspace.sharedWorkspace.notificationCenter removeObserver:theSide];
    [NSNotificationCenter.defaultCenter removeObserver:theSide];
    theSide = nil;
}
