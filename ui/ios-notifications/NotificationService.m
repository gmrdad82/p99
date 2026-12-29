#import <Foundation/Foundation.h>
#import <Intents/Intents.h>
#import <UIKit/UIKit.h>
#import <UserNotifications/UserNotifications.h>

static const NSTimeInterval P99FaceSeconds = 8;
static const NSUInteger P99FaceBytes = 512 * 1024;
static const CGFloat P99FaceSide = 256;
static const CGFloat P99MarkSide = 112;

@interface P99NotificationService : UNNotificationServiceExtension
@property (nonatomic, copy) void (^deliver)(UNNotificationContent*);
@property (nonatomic, strong) UNMutableNotificationContent* content;
@property (nonatomic, strong) NSURLSessionDataTask* fetching;
@property (nonatomic) BOOL done;
@end

static NSString* text(NSDictionary* info, NSString* key)
{
    id value = info[key];
    return [value isKindOfClass:[NSString class]] ? (NSString*)value : nil;
}

static UIColor* colourOf(NSString* hex)
{
    unsigned int rgb = 0x114AFF;
    if (hex.length == 7 && [hex hasPrefix:@"#"])
        [[NSScanner scannerWithString:[hex substringFromIndex:1]] scanHexInt:&rgb];
    return [UIColor colorWithRed:((rgb >> 16) & 0xFF) / 255.0 green:((rgb >> 8) & 0xFF) / 255.0 blue:(rgb & 0xFF) / 255.0 alpha:1];
}

static UIColor* blend(UIColor* colour, UIColor* toward, CGFloat amount)
{
    CGFloat r, g, b, a, r2, g2, b2, a2;
    [colour getRed:&r green:&g blue:&b alpha:&a];
    [toward getRed:&r2 green:&g2 blue:&b2 alpha:&a2];
    return [UIColor colorWithRed:r + (r2 - r) * amount green:g + (g2 - g) * amount blue:b + (b2 - b) * amount alpha:1];
}

static NSData* initialsDisc(NSString* initials, NSString* hex)
{
    NSString* shown = initials.length > 0 && initials.length <= 4 ? initials : @"?";
    UIColor* fill = colourOf(hex);
    UIGraphicsImageRendererFormat* format = [UIGraphicsImageRendererFormat preferredFormat];
    format.scale = 1;
    UIGraphicsImageRenderer* renderer = [[UIGraphicsImageRenderer alloc] initWithSize:CGSizeMake(P99FaceSide, P99FaceSide) format:format];
    return [renderer PNGDataWithActions:^(UIGraphicsImageRendererContext* context) {
        CGContextRef g = context.CGContext;
        CGFloat side = P99FaceSide;
        NSArray* colours = @[ (id)blend(fill, UIColor.whiteColor, 0.3).CGColor, (id)fill.CGColor, (id)blend(fill, UIColor.blackColor, 0.3).CGColor ];
        CGFloat stops[] = { 0, 0.55, 1 };
        CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
        CGGradientRef gradient = CGGradientCreateWithColors(space, (__bridge CFArrayRef)colours, stops);
        CGContextAddEllipseInRect(g, CGRectMake(0, 0, side, side));
        CGContextClip(g);
        CGContextDrawRadialGradient(g, gradient, CGPointMake(side * 0.4, side * 0.35), 0, CGPointMake(side * 0.4, side * 0.35), side * 0.75, kCGGradientDrawsAfterEndLocation);
        CGGradientRelease(gradient);
        CGColorSpaceRelease(space);
        NSShadow* shadow = [NSShadow new];
        shadow.shadowColor = [UIColor colorWithWhite:0 alpha:0.45];
        shadow.shadowOffset = CGSizeMake(0, side * 0.015);
        shadow.shadowBlurRadius = side * 0.03;
        NSDictionary* look = @{
            NSFontAttributeName : [UIFont systemFontOfSize:side * (shown.length > 1 ? 0.4 : 0.5) weight:UIFontWeightBold],
            NSForegroundColorAttributeName : UIColor.whiteColor,
            NSShadowAttributeName : shadow,
        };
        CGSize size = [shown sizeWithAttributes:look];
        [shown drawAtPoint:CGPointMake((side - size.width) / 2, (side - size.height) / 2) withAttributes:look];
    }];
}

static NSData* roundFace(NSData* bytes)
{
    UIImage* image = [UIImage imageWithData:bytes];
    if (!image || image.size.width < 1 || image.size.height < 1)
        return nil;
    UIGraphicsImageRendererFormat* format = [UIGraphicsImageRendererFormat preferredFormat];
    format.scale = 1;
    UIGraphicsImageRenderer* renderer = [[UIGraphicsImageRenderer alloc] initWithSize:CGSizeMake(P99FaceSide, P99FaceSide) format:format];
    return [renderer PNGDataWithActions:^(UIGraphicsImageRendererContext* context) {
        CGFloat side = MIN(image.size.width, image.size.height);
        CGFloat scale = P99FaceSide / side;
        [[UIBezierPath bezierPathWithOvalInRect:CGRectMake(0, 0, P99FaceSide, P99FaceSide)] addClip];
        [image drawInRect:CGRectMake(-(image.size.width - side) / 2 * scale, -(image.size.height - side) / 2 * scale, image.size.width * scale, image.size.height * scale)];
    }];
}

static UIImage* agentMark(NSString* agent)
{
    NSString* file = [agent isEqual:@"claude"] ? @"claude-code-64" : [agent isEqual:@"openai"] ? @"openai-64" : nil;
    NSString* path = file ? [[NSBundle bundleForClass:P99NotificationService.class] pathForResource:file ofType:@"png"] : nil;
    return path ? [UIImage imageWithContentsOfFile:path] : nil;
}

static NSData* marked(NSData* face, UIImage* mark)
{
    UIImage* person = mark ? [UIImage imageWithData:face] : nil;
    if (!person)
        return face;
    UIGraphicsImageRendererFormat* format = [UIGraphicsImageRendererFormat preferredFormat];
    format.scale = 1;
    UIGraphicsImageRenderer* renderer = [[UIGraphicsImageRenderer alloc] initWithSize:CGSizeMake(P99FaceSide, P99FaceSide) format:format];
    return [renderer PNGDataWithActions:^(UIGraphicsImageRendererContext* context) {
        [person drawInRect:CGRectMake(0, 0, P99FaceSide, P99FaceSide)];
        CGFloat reach = (P99FaceSide - P99MarkSide) / 2 * M_SQRT1_2;
        CGRect disc = CGRectMake(P99FaceSide / 2 - reach - P99MarkSide / 2, P99FaceSide / 2 + reach - P99MarkSide / 2, P99MarkSide, P99MarkSide);
        [UIColor.whiteColor setFill];
        [[UIBezierPath bezierPathWithOvalInRect:disc] fill];
        [mark drawInRect:CGRectInset(disc, P99MarkSide * 0.17, P99MarkSide * 0.17)];
    }];
}

static NSString* spoken(NSString* who, NSString* body)
{
    NSString* name = [who stringByAppendingString:@" "];
    NSString* rest = who.length > 0 && [body hasPrefix:name] ? [body substringFromIndex:name.length] : body;
    if (rest.length == 0)
        return body;
    NSRange first = [rest rangeOfComposedCharacterSequenceAtIndex:0];
    return [rest stringByReplacingCharactersInRange:first withString:[rest substringWithRange:first].uppercaseString];
}

static NSURL* facesFolder(void)
{
    NSURL* caches = [NSFileManager.defaultManager URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
    NSURL* folder = [caches URLByAppendingPathComponent:@"p99-faces" isDirectory:YES];
    [NSFileManager.defaultManager createDirectoryAtURL:folder withIntermediateDirectories:YES attributes:nil error:nil];
    return folder;
}

static NSString* safeName(NSString* person)
{
    NSCharacterSet* bad = [[NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-"] invertedSet];
    return [[person componentsSeparatedByCharactersInSet:bad] componentsJoinedByString:@"_"];
}

static void keepFace(NSString* person, NSString* version, NSData* face)
{
    NSURL* folder = facesFolder();
    NSString* prefix = [safeName(person) stringByAppendingString:@"-"];
    NSString* name = [NSString stringWithFormat:@"%@%@.png", prefix, version];
    for (NSString* old in [NSFileManager.defaultManager contentsOfDirectoryAtPath:folder.path error:nil])
        if ([old hasPrefix:prefix] && ![old isEqualToString:name])
            [NSFileManager.defaultManager removeItemAtURL:[folder URLByAppendingPathComponent:old] error:nil];
    [face writeToURL:[folder URLByAppendingPathComponent:name] atomically:YES];
}

static NSData* keptFace(NSString* person, NSString* version)
{
    return [NSData dataWithContentsOfURL:[facesFolder() URLByAppendingPathComponent:[NSString stringWithFormat:@"%@-%@.png", safeName(person), version]]];
}

@implementation P99NotificationService

- (void)didReceiveNotificationRequest:(UNNotificationRequest*)request withContentHandler:(void (^)(UNNotificationContent*))contentHandler
{
    self.deliver = contentHandler;
    self.content = [request.content mutableCopy];
    NSDictionary* info = request.content.userInfo;
    if (!text(info, @"who")) {
        [self hand:self.content];
        return;
    }
    NSString* picture = text(info, @"picture");
    NSString* person = text(info, @"person");
    NSString* version = text(info, @"picture_v");
    NSData* fallback = initialsDisc(text(info, @"initials"), text(info, @"face"));
    BOOL fetchable = [picture hasPrefix:@"https://"] && person.length > 0 && version.length == 16;
    NSData* kept = fetchable ? keptFace(person, version) : nil;
    if (kept || !fetchable) {
        [self finishWith:kept ?: fallback];
        return;
    }
    NSURLSessionConfiguration* config = NSURLSessionConfiguration.ephemeralSessionConfiguration;
    config.timeoutIntervalForRequest = P99FaceSeconds;
    config.timeoutIntervalForResource = P99FaceSeconds;
    NSURLSession* session = [NSURLSession sessionWithConfiguration:config];
    __weak P99NotificationService* weakSelf = self;
    self.fetching = [session dataTaskWithURL:[NSURL URLWithString:picture] completionHandler:^(NSData* data, NSURLResponse* response, NSError* error) {
        NSInteger status = [response isKindOfClass:[NSHTTPURLResponse class]] ? ((NSHTTPURLResponse*)response).statusCode : 0;
        NSData* face = status == 200 && data.length > 0 && data.length <= P99FaceBytes ? roundFace(data) : nil;
        if (face)
            keepFace(person, version, face);
        [session finishTasksAndInvalidate];
        [weakSelf finishWith:face ?: fallback];
    }];
    [self.fetching resume];
}

- (void)finishWith:(NSData*)plain
{
    NSDictionary* info = self.content.userInfo;
    NSData* face = marked(plain, agentMark(text(info, @"agent")));
    NSString* who = text(info, @"who");
    NSString* person = text(info, @"person") ?: who;
    NSString* place = self.content.subtitle;
    NSString* shown = place.length > 0 ? [NSString stringWithFormat:@"%@ · %@", who, place] : who;
    UNMutableNotificationContent* talk = [self.content mutableCopy];
    talk.body = spoken(who, self.content.body);
    INImage* image = [INImage imageWithImageData:face];
    NSPersonNameComponents* names = [NSPersonNameComponents new];
    names.givenName = shown;
    INPerson* sender = [[INPerson alloc] initWithPersonHandle:[[INPersonHandle alloc] initWithValue:person type:INPersonHandleTypeUnknown]
                                              nameComponents:names
                                                 displayName:shown
                                                       image:image
                                           contactIdentifier:nil
                                            customIdentifier:person
                                                        isMe:NO
                                              suggestionType:INPersonSuggestionTypeNone];
    INPerson* reader = [[INPerson alloc] initWithPersonHandle:[[INPersonHandle alloc] initWithValue:@"p99-reader" type:INPersonHandleTypeUnknown]
                                               nameComponents:nil
                                                  displayName:nil
                                                        image:nil
                                            contactIdentifier:nil
                                             customIdentifier:@"p99-reader"
                                                         isMe:YES
                                               suggestionType:INPersonSuggestionTypeNone];
    INSendMessageIntent* intent = [[INSendMessageIntent alloc] initWithRecipients:@[ sender, reader ]
                                                              outgoingMessageType:INOutgoingMessageTypeOutgoingMessageText
                                                                          content:talk.body
                                                               speakableGroupName:[[INSpeakableString alloc] initWithSpokenPhrase:self.content.title]
                                                           conversationIdentifier:self.content.threadIdentifier
                                                                      serviceName:nil
                                                                           sender:sender
                                                                      attachments:nil];
    [intent setImage:image forParameterNamed:@"speakableGroupName"];
    INInteraction* interaction = [[INInteraction alloc] initWithIntent:intent response:nil];
    interaction.direction = INInteractionDirectionIncoming;
    __weak P99NotificationService* weakSelf = self;
    [interaction donateInteractionWithCompletion:^(NSError* donated) {
        P99NotificationService* me = weakSelf;
        if (!me)
            return;
        NSError* failed = nil;
        UNNotificationContent* talking = donated ? nil : [talk contentByUpdatingWithProvider:intent error:&failed];
        if (talking) {
            [me hand:talking];
            return;
        }
        [me attach:face];
        [me hand:me.content];
    }];
}

- (void)attach:(NSData*)face
{
    NSURL* file = [[NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES] URLByAppendingPathComponent:[NSUUID.UUID.UUIDString stringByAppendingString:@".png"]];
    if (![face writeToURL:file atomically:YES])
        return;
    NSError* error = nil;
    UNNotificationAttachment* attachment = [UNNotificationAttachment attachmentWithIdentifier:@"face" URL:file options:@{ UNNotificationAttachmentOptionsTypeHintKey : @"public.png" } error:&error];
    if (attachment)
        self.content.attachments = @[ attachment ];
}

- (void)hand:(UNNotificationContent*)content
{
    @synchronized(self) {
        if (self.done)
            return;
        self.done = YES;
    }
    self.deliver(content);
}

- (void)serviceExtensionTimeWillExpire
{
    [self.fetching cancel];
    [self hand:self.content];
}

@end
