import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:material_ui/material_ui.dart' show GlobalMaterialLocalizations;
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';
import 'app_localizations_hi.dart';
import 'app_localizations_kn.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'gen/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegates.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        ...GlobalMaterialLocalizations.delegates,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('en'),
    Locale('hi'),
    Locale('kn'),
  ];

  /// No description provided for @navHome.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get navHome;

  /// No description provided for @navTrain.
  ///
  /// In en, this message translates to:
  /// **'Train'**
  String get navTrain;

  /// No description provided for @navNutrition.
  ///
  /// In en, this message translates to:
  /// **'Nutrition'**
  String get navNutrition;

  /// No description provided for @navProgress.
  ///
  /// In en, this message translates to:
  /// **'Progress'**
  String get navProgress;

  /// No description provided for @navClasses.
  ///
  /// In en, this message translates to:
  /// **'Classes'**
  String get navClasses;

  /// No description provided for @navCoach.
  ///
  /// In en, this message translates to:
  /// **'Coach'**
  String get navCoach;

  /// No description provided for @navMembership.
  ///
  /// In en, this message translates to:
  /// **'Membership'**
  String get navMembership;

  /// No description provided for @navCommunity.
  ///
  /// In en, this message translates to:
  /// **'Community'**
  String get navCommunity;

  /// No description provided for @navFormcheck.
  ///
  /// In en, this message translates to:
  /// **'Form check'**
  String get navFormcheck;

  /// No description provided for @navTrainer.
  ///
  /// In en, this message translates to:
  /// **'Trainer desk'**
  String get navTrainer;

  /// No description provided for @navAdmin.
  ///
  /// In en, this message translates to:
  /// **'Admin'**
  String get navAdmin;

  /// No description provided for @navSettings.
  ///
  /// In en, this message translates to:
  /// **'Settings'**
  String get navSettings;

  /// No description provided for @navProviders.
  ///
  /// In en, this message translates to:
  /// **'AI providers'**
  String get navProviders;

  /// No description provided for @navMore.
  ///
  /// In en, this message translates to:
  /// **'More'**
  String get navMore;

  /// No description provided for @navMember.
  ///
  /// In en, this message translates to:
  /// **'Member'**
  String get navMember;

  /// No description provided for @navStudio.
  ///
  /// In en, this message translates to:
  /// **'Studio'**
  String get navStudio;

  /// No description provided for @roleMember.
  ///
  /// In en, this message translates to:
  /// **'Member'**
  String get roleMember;

  /// No description provided for @roleTrainer.
  ///
  /// In en, this message translates to:
  /// **'Trainer'**
  String get roleTrainer;

  /// No description provided for @roleAdmin.
  ///
  /// In en, this message translates to:
  /// **'Admin'**
  String get roleAdmin;

  /// No description provided for @dashGreetingMorning.
  ///
  /// In en, this message translates to:
  /// **'Good morning'**
  String get dashGreetingMorning;

  /// No description provided for @dashGreetingAfternoon.
  ///
  /// In en, this message translates to:
  /// **'Good afternoon'**
  String get dashGreetingAfternoon;

  /// No description provided for @dashGreetingEvening.
  ///
  /// In en, this message translates to:
  /// **'Good evening'**
  String get dashGreetingEvening;

  /// No description provided for @dashTodaysWorkout.
  ///
  /// In en, this message translates to:
  /// **'Today\'s session'**
  String get dashTodaysWorkout;

  /// No description provided for @dashRestDay.
  ///
  /// In en, this message translates to:
  /// **'Recovery day'**
  String get dashRestDay;

  /// No description provided for @dashRestDayText.
  ///
  /// In en, this message translates to:
  /// **'Walk 8–10k steps, stretch hips and upper back, sleep 7+ hours.'**
  String get dashRestDayText;

  /// No description provided for @dashStart.
  ///
  /// In en, this message translates to:
  /// **'Start session'**
  String get dashStart;

  /// No description provided for @dashCalories.
  ///
  /// In en, this message translates to:
  /// **'Calories'**
  String get dashCalories;

  /// No description provided for @dashProtein.
  ///
  /// In en, this message translates to:
  /// **'Protein'**
  String get dashProtein;

  /// No description provided for @dashWater.
  ///
  /// In en, this message translates to:
  /// **'Water'**
  String get dashWater;

  /// No description provided for @dashStreak.
  ///
  /// In en, this message translates to:
  /// **'Streak'**
  String get dashStreak;

  /// No description provided for @dashDays.
  ///
  /// In en, this message translates to:
  /// **'days'**
  String get dashDays;

  /// No description provided for @dashNextClass.
  ///
  /// In en, this message translates to:
  /// **'Next class'**
  String get dashNextClass;

  /// No description provided for @dashNoClass.
  ///
  /// In en, this message translates to:
  /// **'No class booked'**
  String get dashNoClass;

  /// No description provided for @dashBookOne.
  ///
  /// In en, this message translates to:
  /// **'Book a class'**
  String get dashBookOne;

  /// No description provided for @dashThisWeek.
  ///
  /// In en, this message translates to:
  /// **'This week'**
  String get dashThisWeek;

  /// No description provided for @dashLeft.
  ///
  /// In en, this message translates to:
  /// **'left'**
  String get dashLeft;

  /// No description provided for @dashGlasses.
  ///
  /// In en, this message translates to:
  /// **'glasses'**
  String get dashGlasses;

  /// No description provided for @dashWeight.
  ///
  /// In en, this message translates to:
  /// **'Weight'**
  String get dashWeight;

  /// No description provided for @dashMembershipEnds.
  ///
  /// In en, this message translates to:
  /// **'Membership ends in'**
  String get dashMembershipEnds;

  /// No description provided for @dashCoachSays.
  ///
  /// In en, this message translates to:
  /// **'Coach note'**
  String get dashCoachSays;

  /// No description provided for @dashExercises.
  ///
  /// In en, this message translates to:
  /// **'exercises'**
  String get dashExercises;

  /// No description provided for @dashMinutes.
  ///
  /// In en, this message translates to:
  /// **'min'**
  String get dashMinutes;

  /// No description provided for @commonSave.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get commonSave;

  /// No description provided for @commonCancel.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get commonCancel;

  /// No description provided for @commonAdd.
  ///
  /// In en, this message translates to:
  /// **'Add'**
  String get commonAdd;

  /// No description provided for @commonContinue.
  ///
  /// In en, this message translates to:
  /// **'Continue'**
  String get commonContinue;

  /// No description provided for @commonBack.
  ///
  /// In en, this message translates to:
  /// **'Back'**
  String get commonBack;

  /// No description provided for @commonSearch.
  ///
  /// In en, this message translates to:
  /// **'Search'**
  String get commonSearch;

  /// No description provided for @commonAll.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get commonAll;

  /// No description provided for @commonVeg.
  ///
  /// In en, this message translates to:
  /// **'Veg'**
  String get commonVeg;

  /// No description provided for @commonNonveg.
  ///
  /// In en, this message translates to:
  /// **'Non-veg'**
  String get commonNonveg;

  /// No description provided for @commonVegan.
  ///
  /// In en, this message translates to:
  /// **'Vegan'**
  String get commonVegan;

  /// No description provided for @commonEgg.
  ///
  /// In en, this message translates to:
  /// **'Egg'**
  String get commonEgg;

  /// No description provided for @commonBook.
  ///
  /// In en, this message translates to:
  /// **'Book'**
  String get commonBook;

  /// No description provided for @commonCancelBooking.
  ///
  /// In en, this message translates to:
  /// **'Cancel booking'**
  String get commonCancelBooking;

  /// No description provided for @commonJoinWaitlist.
  ///
  /// In en, this message translates to:
  /// **'Join waitlist'**
  String get commonJoinWaitlist;

  /// No description provided for @commonSeatsLeft.
  ///
  /// In en, this message translates to:
  /// **'seats left'**
  String get commonSeatsLeft;

  /// No description provided for @commonFull.
  ///
  /// In en, this message translates to:
  /// **'Full'**
  String get commonFull;

  /// No description provided for @commonSend.
  ///
  /// In en, this message translates to:
  /// **'Send'**
  String get commonSend;

  /// No description provided for @commonLanguage.
  ///
  /// In en, this message translates to:
  /// **'Language'**
  String get commonLanguage;

  /// No description provided for @commonTheme.
  ///
  /// In en, this message translates to:
  /// **'Theme'**
  String get commonTheme;

  /// No description provided for @onbWelcome.
  ///
  /// In en, this message translates to:
  /// **'Train with a plan.'**
  String get onbWelcome;

  /// No description provided for @onbTagline.
  ///
  /// In en, this message translates to:
  /// **'Training, food and coaching for FitCognix members across Hubballi–Dharwad.'**
  String get onbTagline;

  /// No description provided for @onbStep1.
  ///
  /// In en, this message translates to:
  /// **'About you'**
  String get onbStep1;

  /// No description provided for @onbStep2.
  ///
  /// In en, this message translates to:
  /// **'Your goal'**
  String get onbStep2;

  /// No description provided for @onbStep3.
  ///
  /// In en, this message translates to:
  /// **'Health check'**
  String get onbStep3;

  /// No description provided for @onbStep4.
  ///
  /// In en, this message translates to:
  /// **'Language'**
  String get onbStep4;

  /// No description provided for @onbName.
  ///
  /// In en, this message translates to:
  /// **'Full name'**
  String get onbName;

  /// No description provided for @onbPhone.
  ///
  /// In en, this message translates to:
  /// **'Mobile number'**
  String get onbPhone;

  /// No description provided for @onbAge.
  ///
  /// In en, this message translates to:
  /// **'Age'**
  String get onbAge;

  /// No description provided for @onbGender.
  ///
  /// In en, this message translates to:
  /// **'Gender'**
  String get onbGender;

  /// No description provided for @onbMale.
  ///
  /// In en, this message translates to:
  /// **'Male'**
  String get onbMale;

  /// No description provided for @onbFemale.
  ///
  /// In en, this message translates to:
  /// **'Female'**
  String get onbFemale;

  /// No description provided for @onbOther.
  ///
  /// In en, this message translates to:
  /// **'Other'**
  String get onbOther;

  /// No description provided for @onbHeight.
  ///
  /// In en, this message translates to:
  /// **'Height (cm)'**
  String get onbHeight;

  /// No description provided for @onbWeight.
  ///
  /// In en, this message translates to:
  /// **'Weight (kg)'**
  String get onbWeight;

  /// No description provided for @onbDiet.
  ///
  /// In en, this message translates to:
  /// **'Food preference'**
  String get onbDiet;

  /// No description provided for @onbLevel.
  ///
  /// In en, this message translates to:
  /// **'Training experience'**
  String get onbLevel;

  /// No description provided for @onbBeginner.
  ///
  /// In en, this message translates to:
  /// **'Beginner'**
  String get onbBeginner;

  /// No description provided for @onbIntermediate.
  ///
  /// In en, this message translates to:
  /// **'Intermediate'**
  String get onbIntermediate;

  /// No description provided for @onbAdvanced.
  ///
  /// In en, this message translates to:
  /// **'Advanced'**
  String get onbAdvanced;

  /// No description provided for @onbGoalQ.
  ///
  /// In en, this message translates to:
  /// **'What are you training for?'**
  String get onbGoalQ;

  /// No description provided for @onbHealthQ.
  ///
  /// In en, this message translates to:
  /// **'Answer honestly. This keeps your plan safe.'**
  String get onbHealthQ;

  /// No description provided for @onbYes.
  ///
  /// In en, this message translates to:
  /// **'Yes'**
  String get onbYes;

  /// No description provided for @onbNo.
  ///
  /// In en, this message translates to:
  /// **'No'**
  String get onbNo;

  /// No description provided for @onbDoctor.
  ///
  /// In en, this message translates to:
  /// **'Please talk to a doctor before starting a new exercise programme. You can still use the app; your trainer will keep sessions light until you have clearance.'**
  String get onbDoctor;

  /// No description provided for @onbFinish.
  ///
  /// In en, this message translates to:
  /// **'Finish setup'**
  String get onbFinish;

  /// No description provided for @goalFatLoss.
  ///
  /// In en, this message translates to:
  /// **'Fat loss'**
  String get goalFatLoss;

  /// No description provided for @goalWeightGain.
  ///
  /// In en, this message translates to:
  /// **'Weight gain'**
  String get goalWeightGain;

  /// No description provided for @goalStrength.
  ///
  /// In en, this message translates to:
  /// **'Strength'**
  String get goalStrength;

  /// No description provided for @goalBodybuilding.
  ///
  /// In en, this message translates to:
  /// **'Bodybuilding'**
  String get goalBodybuilding;

  /// No description provided for @goalTransformation.
  ///
  /// In en, this message translates to:
  /// **'Transformation'**
  String get goalTransformation;

  /// No description provided for @goalGeneral.
  ///
  /// In en, this message translates to:
  /// **'General fitness'**
  String get goalGeneral;

  /// No description provided for @parqHeart.
  ///
  /// In en, this message translates to:
  /// **'Has a doctor ever said you have a heart condition?'**
  String get parqHeart;

  /// No description provided for @parqChest.
  ///
  /// In en, this message translates to:
  /// **'Do you feel chest pain during physical activity?'**
  String get parqChest;

  /// No description provided for @parqDizzy.
  ///
  /// In en, this message translates to:
  /// **'Do you lose balance from dizziness or ever lose consciousness?'**
  String get parqDizzy;

  /// No description provided for @parqJoint.
  ///
  /// In en, this message translates to:
  /// **'Do you have a bone or joint problem that activity could worsen?'**
  String get parqJoint;

  /// No description provided for @parqBp.
  ///
  /// In en, this message translates to:
  /// **'Are you on medication for blood pressure or a heart condition?'**
  String get parqBp;

  /// No description provided for @parqDiabetes.
  ///
  /// In en, this message translates to:
  /// **'Do you have diabetes or take blood-sugar medication?'**
  String get parqDiabetes;

  /// No description provided for @parqPregnant.
  ///
  /// In en, this message translates to:
  /// **'Are you pregnant or have you delivered in the last 6 months?'**
  String get parqPregnant;

  /// No description provided for @parqOther.
  ///
  /// In en, this message translates to:
  /// **'Any other reason you should not exercise without supervision?'**
  String get parqOther;

  /// No description provided for @coachPlaceholder.
  ///
  /// In en, this message translates to:
  /// **'Ask about training, food, recovery…'**
  String get coachPlaceholder;

  /// No description provided for @coachDisclaimer.
  ///
  /// In en, this message translates to:
  /// **'Coaching guidance only. Not medical advice.'**
  String get coachDisclaimer;

  /// No description provided for @coachListening.
  ///
  /// In en, this message translates to:
  /// **'Listening…'**
  String get coachListening;

  /// No description provided for @appName.
  ///
  /// In en, this message translates to:
  /// **'FitCognix'**
  String get appName;

  /// No description provided for @loginTitle.
  ///
  /// In en, this message translates to:
  /// **'Sign in with your mobile'**
  String get loginTitle;

  /// No description provided for @loginPhoneHint.
  ///
  /// In en, this message translates to:
  /// **'10-digit mobile number'**
  String get loginPhoneHint;

  /// No description provided for @loginSendOtp.
  ///
  /// In en, this message translates to:
  /// **'Send OTP'**
  String get loginSendOtp;

  /// No description provided for @loginOtpSent.
  ///
  /// In en, this message translates to:
  /// **'Code sent to {phone}'**
  String loginOtpSent(String phone);

  /// No description provided for @loginOtpLabel.
  ///
  /// In en, this message translates to:
  /// **'6-digit code'**
  String get loginOtpLabel;

  /// No description provided for @loginVerify.
  ///
  /// In en, this message translates to:
  /// **'Verify and continue'**
  String get loginVerify;

  /// No description provided for @loginChangeNumber.
  ///
  /// In en, this message translates to:
  /// **'Change number'**
  String get loginChangeNumber;

  /// No description provided for @loginTryDemo.
  ///
  /// In en, this message translates to:
  /// **'Explore the demo'**
  String get loginTryDemo;

  /// No description provided for @loginDemoNote.
  ///
  /// In en, this message translates to:
  /// **'The demo runs offline on sample data. Nothing leaves your phone.'**
  String get loginDemoNote;

  /// No description provided for @loginNoServer.
  ///
  /// In en, this message translates to:
  /// **'No server configured. Build with --dart-define=API_URL or use the demo.'**
  String get loginNoServer;

  /// No description provided for @trainProgrammes.
  ///
  /// In en, this message translates to:
  /// **'Programmes'**
  String get trainProgrammes;

  /// No description provided for @trainLibrary.
  ///
  /// In en, this message translates to:
  /// **'Library'**
  String get trainLibrary;

  /// No description provided for @trainHistory.
  ///
  /// In en, this message translates to:
  /// **'History'**
  String get trainHistory;

  /// No description provided for @trainPrs.
  ///
  /// In en, this message translates to:
  /// **'Personal records'**
  String get trainPrs;

  /// No description provided for @trainRest.
  ///
  /// In en, this message translates to:
  /// **'Rest'**
  String get trainRest;

  /// No description provided for @trainLogSet.
  ///
  /// In en, this message translates to:
  /// **'Log set'**
  String get trainLogSet;

  /// No description provided for @trainFinish.
  ///
  /// In en, this message translates to:
  /// **'Finish session'**
  String get trainFinish;

  /// No description provided for @trainSkip.
  ///
  /// In en, this message translates to:
  /// **'Skip'**
  String get trainSkip;

  /// No description provided for @trainUseProgramme.
  ///
  /// In en, this message translates to:
  /// **'Use this programme'**
  String get trainUseProgramme;

  /// No description provided for @trainCurrent.
  ///
  /// In en, this message translates to:
  /// **'Current'**
  String get trainCurrent;

  /// No description provided for @trainVolume.
  ///
  /// In en, this message translates to:
  /// **'Weekly volume'**
  String get trainVolume;

  /// No description provided for @trainSaved.
  ///
  /// In en, this message translates to:
  /// **'Session saved'**
  String get trainSaved;

  /// No description provided for @nutDayLog.
  ///
  /// In en, this message translates to:
  /// **'Day log'**
  String get nutDayLog;

  /// No description provided for @nutFoods.
  ///
  /// In en, this message translates to:
  /// **'Foods'**
  String get nutFoods;

  /// No description provided for @nutPlan.
  ///
  /// In en, this message translates to:
  /// **'7-day plan'**
  String get nutPlan;

  /// No description provided for @nutGrocery.
  ///
  /// In en, this message translates to:
  /// **'Grocery list'**
  String get nutGrocery;

  /// No description provided for @nutAddFood.
  ///
  /// In en, this message translates to:
  /// **'Add food'**
  String get nutAddFood;

  /// No description provided for @nutBreakfast.
  ///
  /// In en, this message translates to:
  /// **'Breakfast'**
  String get nutBreakfast;

  /// No description provided for @nutLunch.
  ///
  /// In en, this message translates to:
  /// **'Lunch'**
  String get nutLunch;

  /// No description provided for @nutSnack.
  ///
  /// In en, this message translates to:
  /// **'Snack'**
  String get nutSnack;

  /// No description provided for @nutDinner.
  ///
  /// In en, this message translates to:
  /// **'Dinner'**
  String get nutDinner;

  /// No description provided for @nutCarbs.
  ///
  /// In en, this message translates to:
  /// **'Carbs'**
  String get nutCarbs;

  /// No description provided for @nutFat.
  ///
  /// In en, this message translates to:
  /// **'Fat'**
  String get nutFat;

  /// No description provided for @nutLast7.
  ///
  /// In en, this message translates to:
  /// **'Last 7 days'**
  String get nutLast7;

  /// No description provided for @nutServings.
  ///
  /// In en, this message translates to:
  /// **'servings'**
  String get nutServings;

  /// No description provided for @progBmi.
  ///
  /// In en, this message translates to:
  /// **'BMI'**
  String get progBmi;

  /// No description provided for @progBodyFat.
  ///
  /// In en, this message translates to:
  /// **'Body fat'**
  String get progBodyFat;

  /// No description provided for @progLean.
  ///
  /// In en, this message translates to:
  /// **'Lean mass'**
  String get progLean;

  /// No description provided for @progMeasurements.
  ///
  /// In en, this message translates to:
  /// **'Measurements'**
  String get progMeasurements;

  /// No description provided for @progPhotos.
  ///
  /// In en, this message translates to:
  /// **'Private photos'**
  String get progPhotos;

  /// No description provided for @progPhotosNote.
  ///
  /// In en, this message translates to:
  /// **'Photos stay on this phone.'**
  String get progPhotosNote;

  /// No description provided for @progAddEntry.
  ///
  /// In en, this message translates to:
  /// **'Add check-in'**
  String get progAddEntry;

  /// No description provided for @progAddPhoto.
  ///
  /// In en, this message translates to:
  /// **'Add photo'**
  String get progAddPhoto;

  /// No description provided for @classesBooked.
  ///
  /// In en, this message translates to:
  /// **'Booked'**
  String get classesBooked;

  /// No description provided for @classesWaitlisted.
  ///
  /// In en, this message translates to:
  /// **'Waitlisted'**
  String get classesWaitlisted;

  /// No description provided for @classesPtCredits.
  ///
  /// In en, this message translates to:
  /// **'PT credits'**
  String get classesPtCredits;

  /// No description provided for @memCard.
  ///
  /// In en, this message translates to:
  /// **'Member card'**
  String get memCard;

  /// No description provided for @memValidTill.
  ///
  /// In en, this message translates to:
  /// **'Valid till'**
  String get memValidTill;

  /// No description provided for @memShowQr.
  ///
  /// In en, this message translates to:
  /// **'Show this at the front desk to check in.'**
  String get memShowQr;

  /// No description provided for @memPlans.
  ///
  /// In en, this message translates to:
  /// **'Plans'**
  String get memPlans;

  /// No description provided for @memPay.
  ///
  /// In en, this message translates to:
  /// **'Pay {amount}'**
  String memPay(String amount);

  /// No description provided for @memInvoices.
  ///
  /// In en, this message translates to:
  /// **'Invoices'**
  String get memInvoices;

  /// No description provided for @memFreeze.
  ///
  /// In en, this message translates to:
  /// **'Freeze membership'**
  String get memFreeze;

  /// No description provided for @memGst.
  ///
  /// In en, this message translates to:
  /// **'incl. 18% GST'**
  String get memGst;

  /// No description provided for @memPaid.
  ///
  /// In en, this message translates to:
  /// **'Payment received'**
  String get memPaid;

  /// No description provided for @memPayFailed.
  ///
  /// In en, this message translates to:
  /// **'Payment did not go through'**
  String get memPayFailed;

  /// No description provided for @commChallenges.
  ///
  /// In en, this message translates to:
  /// **'Challenges'**
  String get commChallenges;

  /// No description provided for @commLeaderboard.
  ///
  /// In en, this message translates to:
  /// **'Leaderboard'**
  String get commLeaderboard;

  /// No description provided for @commBadges.
  ///
  /// In en, this message translates to:
  /// **'Badges'**
  String get commBadges;

  /// No description provided for @commJoin.
  ///
  /// In en, this message translates to:
  /// **'Join'**
  String get commJoin;

  /// No description provided for @commMarkToday.
  ///
  /// In en, this message translates to:
  /// **'Mark today done'**
  String get commMarkToday;

  /// No description provided for @coachSafety.
  ///
  /// In en, this message translates to:
  /// **'Safety note'**
  String get coachSafety;

  /// No description provided for @coachOffline.
  ///
  /// In en, this message translates to:
  /// **'Offline answer — connect to the FitCognix server for the full coach.'**
  String get coachOffline;

  /// No description provided for @coachSpeak.
  ///
  /// In en, this message translates to:
  /// **'Read replies aloud'**
  String get coachSpeak;

  /// No description provided for @coachThinking.
  ///
  /// In en, this message translates to:
  /// **'Thinking…'**
  String get coachThinking;

  /// No description provided for @formSquat.
  ///
  /// In en, this message translates to:
  /// **'Squat'**
  String get formSquat;

  /// No description provided for @formPushup.
  ///
  /// In en, this message translates to:
  /// **'Push-up'**
  String get formPushup;

  /// No description provided for @formReps.
  ///
  /// In en, this message translates to:
  /// **'Reps'**
  String get formReps;

  /// No description provided for @formStart.
  ///
  /// In en, this message translates to:
  /// **'Start camera'**
  String get formStart;

  /// No description provided for @formStop.
  ///
  /// In en, this message translates to:
  /// **'Stop'**
  String get formStop;

  /// No description provided for @formPrivacy.
  ///
  /// In en, this message translates to:
  /// **'Runs on your phone. Video never leaves the device.'**
  String get formPrivacy;

  /// No description provided for @trainerMembers.
  ///
  /// In en, this message translates to:
  /// **'My members'**
  String get trainerMembers;

  /// No description provided for @trainerReviews.
  ///
  /// In en, this message translates to:
  /// **'Plans to review'**
  String get trainerReviews;

  /// No description provided for @trainerApprove.
  ///
  /// In en, this message translates to:
  /// **'Approve'**
  String get trainerApprove;

  /// No description provided for @trainerSendBack.
  ///
  /// In en, this message translates to:
  /// **'Send back'**
  String get trainerSendBack;

  /// No description provided for @trainerScan.
  ///
  /// In en, this message translates to:
  /// **'Scan check-in'**
  String get trainerScan;

  /// No description provided for @trainerSessions.
  ///
  /// In en, this message translates to:
  /// **'Session log'**
  String get trainerSessions;

  /// No description provided for @setDataSource.
  ///
  /// In en, this message translates to:
  /// **'Data source'**
  String get setDataSource;

  /// No description provided for @setDemo.
  ///
  /// In en, this message translates to:
  /// **'Demo (offline)'**
  String get setDemo;

  /// No description provided for @setLive.
  ///
  /// In en, this message translates to:
  /// **'FitCognix server'**
  String get setLive;

  /// No description provided for @setThemeSystem.
  ///
  /// In en, this message translates to:
  /// **'System'**
  String get setThemeSystem;

  /// No description provided for @setThemeLight.
  ///
  /// In en, this message translates to:
  /// **'Light'**
  String get setThemeLight;

  /// No description provided for @setThemeDark.
  ///
  /// In en, this message translates to:
  /// **'Dark'**
  String get setThemeDark;

  /// No description provided for @setRole.
  ///
  /// In en, this message translates to:
  /// **'View as'**
  String get setRole;

  /// No description provided for @setReset.
  ///
  /// In en, this message translates to:
  /// **'Reset demo data'**
  String get setReset;

  /// No description provided for @setHealth.
  ///
  /// In en, this message translates to:
  /// **'Sync steps from Google Fit / Apple Health'**
  String get setHealth;

  /// No description provided for @setSignOut.
  ///
  /// In en, this message translates to:
  /// **'Sign out'**
  String get setSignOut;

  /// No description provided for @commonDone.
  ///
  /// In en, this message translates to:
  /// **'Done'**
  String get commonDone;

  /// No description provided for @commonClose.
  ///
  /// In en, this message translates to:
  /// **'Close'**
  String get commonClose;

  /// No description provided for @commonDelete.
  ///
  /// In en, this message translates to:
  /// **'Delete'**
  String get commonDelete;

  /// No description provided for @commonRetry.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get commonRetry;

  /// No description provided for @commonToday.
  ///
  /// In en, this message translates to:
  /// **'Today'**
  String get commonToday;

  /// No description provided for @commonSteps.
  ///
  /// In en, this message translates to:
  /// **'Steps'**
  String get commonSteps;

  /// No description provided for @commonOfflineQueued.
  ///
  /// In en, this message translates to:
  /// **'Saved. It will sync when you are back online.'**
  String get commonOfflineQueued;

  /// No description provided for @navDesk.
  ///
  /// In en, this message translates to:
  /// **'Desk'**
  String get navDesk;

  /// No description provided for @trainerNoMembers.
  ///
  /// In en, this message translates to:
  /// **'No members assigned yet.'**
  String get trainerNoMembers;

  /// No description provided for @trainerLastVisit.
  ///
  /// In en, this message translates to:
  /// **'Last visit'**
  String get trainerLastVisit;

  /// No description provided for @trainerFlags.
  ///
  /// In en, this message translates to:
  /// **'Safety-flagged questions'**
  String get trainerFlags;

  /// No description provided for @trainerLogSession.
  ///
  /// In en, this message translates to:
  /// **'Log session'**
  String get trainerLogSession;

  /// No description provided for @trainerNotes.
  ///
  /// In en, this message translates to:
  /// **'Notes'**
  String get trainerNotes;

  /// No description provided for @trainerAssign.
  ///
  /// In en, this message translates to:
  /// **'Assign programme'**
  String get trainerAssign;

  /// No description provided for @trainerCheckedIn.
  ///
  /// In en, this message translates to:
  /// **'Checked in'**
  String get trainerCheckedIn;

  /// No description provided for @trainerExpiresIn.
  ///
  /// In en, this message translates to:
  /// **'Membership ends'**
  String get trainerExpiresIn;

  /// No description provided for @trainerInactive.
  ///
  /// In en, this message translates to:
  /// **'Inactive 7+ days'**
  String get trainerInactive;

  /// No description provided for @trainerPointCamera.
  ///
  /// In en, this message translates to:
  /// **'Point the camera at the member\'s QR card.'**
  String get trainerPointCamera;

  /// No description provided for @trainerNothingPending.
  ///
  /// In en, this message translates to:
  /// **'Nothing waiting for review.'**
  String get trainerNothingPending;

  /// No description provided for @formNeedsDevice.
  ///
  /// In en, this message translates to:
  /// **'Form check needs the phone camera. It is not available on this device.'**
  String get formNeedsDevice;

  /// No description provided for @formNoPose.
  ///
  /// In en, this message translates to:
  /// **'Step back until your whole body is in frame.'**
  String get formNoPose;

  /// No description provided for @setServer.
  ///
  /// In en, this message translates to:
  /// **'Server'**
  String get setServer;

  /// No description provided for @photoLog.
  ///
  /// In en, this message translates to:
  /// **'Log from a photo'**
  String get photoLog;

  /// No description provided for @photoTake.
  ///
  /// In en, this message translates to:
  /// **'Take a photo'**
  String get photoTake;

  /// No description provided for @photoPick.
  ///
  /// In en, this message translates to:
  /// **'Choose from gallery'**
  String get photoPick;

  /// No description provided for @photoPrivacy.
  ///
  /// In en, this message translates to:
  /// **'The photo goes to your FitCognix server only to read the plate. It is not stored.'**
  String get photoPrivacy;

  /// No description provided for @photoAnalyzing.
  ///
  /// In en, this message translates to:
  /// **'Reading your plate…'**
  String get photoAnalyzing;

  /// No description provided for @photoReview.
  ///
  /// In en, this message translates to:
  /// **'Check before logging'**
  String get photoReview;

  /// No description provided for @photoEstimate.
  ///
  /// In en, this message translates to:
  /// **'Approximate estimate'**
  String get photoEstimate;

  /// No description provided for @photoDisclaimer.
  ///
  /// In en, this message translates to:
  /// **'Estimated from a photo. Portions, oil and ghee are hard to see, so treat these numbers as approximate and correct anything that looks off. Not medical or dietary advice.'**
  String get photoDisclaimer;

  /// No description provided for @photoConfHigh.
  ///
  /// In en, this message translates to:
  /// **'Likely'**
  String get photoConfHigh;

  /// No description provided for @photoConfMedium.
  ///
  /// In en, this message translates to:
  /// **'Maybe'**
  String get photoConfMedium;

  /// No description provided for @photoConfLow.
  ///
  /// In en, this message translates to:
  /// **'Unsure — check'**
  String get photoConfLow;

  /// No description provided for @photoMatched.
  ///
  /// In en, this message translates to:
  /// **'Food database'**
  String get photoMatched;

  /// No description provided for @photoCustom.
  ///
  /// In en, this message translates to:
  /// **'AI estimate'**
  String get photoCustom;

  /// No description provided for @photoChangeFood.
  ///
  /// In en, this message translates to:
  /// **'Change food'**
  String get photoChangeFood;

  /// No description provided for @photoRemove.
  ///
  /// In en, this message translates to:
  /// **'Remove'**
  String get photoRemove;

  /// No description provided for @photoAddFood.
  ///
  /// In en, this message translates to:
  /// **'Add a missed food'**
  String get photoAddFood;

  /// No description provided for @photoNothing.
  ///
  /// In en, this message translates to:
  /// **'Nothing found in this photo. Try a closer, well-lit shot or add foods by hand.'**
  String get photoNothing;

  /// No description provided for @photoFailed.
  ///
  /// In en, this message translates to:
  /// **'Couldn’t read the photo right now. Try again, or add foods by hand.'**
  String get photoFailed;

  /// No description provided for @photoDemo.
  ///
  /// In en, this message translates to:
  /// **'Demo result. Connect a server to read your own photos.'**
  String get photoDemo;

  /// No description provided for @photoNoCamera.
  ///
  /// In en, this message translates to:
  /// **'The camera is not available on this device.'**
  String get photoNoCamera;

  /// No description provided for @ovTitle.
  ///
  /// In en, this message translates to:
  /// **'Next step'**
  String get ovTitle;

  /// No description provided for @ovAccept.
  ///
  /// In en, this message translates to:
  /// **'Use this'**
  String get ovAccept;

  /// No description provided for @ovApplied.
  ///
  /// In en, this message translates to:
  /// **'Applied'**
  String get ovApplied;

  /// No description provided for @photoLogItems.
  ///
  /// In en, this message translates to:
  /// **'Log {count} items'**
  String photoLogItems(int count);

  /// No description provided for @photoLogged.
  ///
  /// In en, this message translates to:
  /// **'{count} items logged to {slot}'**
  String photoLogged(int count, String slot);

  /// No description provided for @photoVia.
  ///
  /// In en, this message translates to:
  /// **'Read by {provider}'**
  String photoVia(String provider);

  /// No description provided for @ovUp.
  ///
  /// In en, this message translates to:
  /// **'Last time you hit every rep. Try {kg} kg × {reps}.'**
  String ovUp(String kg, int reps);

  /// No description provided for @ovReps.
  ///
  /// In en, this message translates to:
  /// **'Same weight, aim for {reps} reps a set ({kg} kg).'**
  String ovReps(String kg, int reps);

  /// No description provided for @ovRepeat.
  ///
  /// In en, this message translates to:
  /// **'Repeat {kg} kg × {reps} and own every rep.'**
  String ovRepeat(String kg, int reps);

  /// No description provided for @ovDeload.
  ///
  /// In en, this message translates to:
  /// **'Two tough sessions in a row. Drop to {kg} kg × {reps} and build back up.'**
  String ovDeload(String kg, int reps);

  /// No description provided for @ovBodyweight.
  ///
  /// In en, this message translates to:
  /// **'Aim for {reps} reps a set this time.'**
  String ovBodyweight(int reps);

  /// No description provided for @roleManager.
  ///
  /// In en, this message translates to:
  /// **'Manager'**
  String get roleManager;

  /// No description provided for @navBranches.
  ///
  /// In en, this message translates to:
  /// **'Branches'**
  String get navBranches;

  /// No description provided for @brAll.
  ///
  /// In en, this message translates to:
  /// **'All branches'**
  String get brAll;

  /// No description provided for @brScopeNote.
  ///
  /// In en, this message translates to:
  /// **'You see only your own branch.'**
  String get brScopeNote;

  /// No description provided for @brNetRevenue.
  ///
  /// In en, this message translates to:
  /// **'Net revenue'**
  String get brNetRevenue;

  /// No description provided for @brMargin.
  ///
  /// In en, this message translates to:
  /// **'Margin'**
  String get brMargin;

  /// No description provided for @brActive.
  ///
  /// In en, this message translates to:
  /// **'Active members'**
  String get brActive;

  /// No description provided for @brStaffToday.
  ///
  /// In en, this message translates to:
  /// **'Staff present today'**
  String get brStaffToday;

  /// No description provided for @brPendingTransfers.
  ///
  /// In en, this message translates to:
  /// **'Pending transfers'**
  String get brPendingTransfers;

  /// No description provided for @brFranchise.
  ///
  /// In en, this message translates to:
  /// **'Franchise'**
  String get brFranchise;

  /// No description provided for @brCompany.
  ///
  /// In en, this message translates to:
  /// **'Company-owned'**
  String get brCompany;

  /// No description provided for @brLastMonth.
  ///
  /// In en, this message translates to:
  /// **'Last month'**
  String get brLastMonth;

  /// No description provided for @navMessages.
  ///
  /// In en, this message translates to:
  /// **'Messages'**
  String get navMessages;

  /// No description provided for @navInbox.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get navInbox;

  /// No description provided for @navPrivacy.
  ///
  /// In en, this message translates to:
  /// **'Privacy centre'**
  String get navPrivacy;

  /// No description provided for @commTabChallenges.
  ///
  /// In en, this message translates to:
  /// **'Challenges'**
  String get commTabChallenges;

  /// No description provided for @commTabActivities.
  ///
  /// In en, this message translates to:
  /// **'Activities'**
  String get commTabActivities;

  /// No description provided for @commTabStories.
  ///
  /// In en, this message translates to:
  /// **'Stories'**
  String get commTabStories;

  /// No description provided for @commMembers.
  ///
  /// In en, this message translates to:
  /// **'{count} members'**
  String commMembers(int count);

  /// No description provided for @commDaysBehind.
  ///
  /// In en, this message translates to:
  /// **'{count} days behind — check off today to catch up'**
  String commDaysBehind(int count);

  /// No description provided for @commChallengeBoard.
  ///
  /// In en, this message translates to:
  /// **'Challenge leaderboard'**
  String get commChallengeBoard;

  /// No description provided for @commCompleted.
  ///
  /// In en, this message translates to:
  /// **'Completed'**
  String get commCompleted;

  /// No description provided for @commRsvp.
  ///
  /// In en, this message translates to:
  /// **'RSVP'**
  String get commRsvp;

  /// No description provided for @commGoing.
  ///
  /// In en, this message translates to:
  /// **'You’re going'**
  String get commGoing;

  /// No description provided for @commWaitlisted.
  ///
  /// In en, this message translates to:
  /// **'Waitlist #{count}'**
  String commWaitlisted(int count);

  /// No description provided for @commLeave.
  ///
  /// In en, this message translates to:
  /// **'Leave'**
  String get commLeave;

  /// No description provided for @commPlacesLeft.
  ///
  /// In en, this message translates to:
  /// **'{count} places left'**
  String commPlacesLeft(int count);

  /// No description provided for @commMap.
  ///
  /// In en, this message translates to:
  /// **'Map'**
  String get commMap;

  /// No description provided for @commHost.
  ///
  /// In en, this message translates to:
  /// **'Host'**
  String get commHost;

  /// No description provided for @commShareStory.
  ///
  /// In en, this message translates to:
  /// **'Share your story'**
  String get commShareStory;

  /// No description provided for @commStoryQuote.
  ///
  /// In en, this message translates to:
  /// **'In your words (at least 20 characters)'**
  String get commStoryQuote;

  /// No description provided for @commStoryWeeks.
  ///
  /// In en, this message translates to:
  /// **'Weeks'**
  String get commStoryWeeks;

  /// No description provided for @commStoryBefore.
  ///
  /// In en, this message translates to:
  /// **'Before (kg)'**
  String get commStoryBefore;

  /// No description provided for @commStoryAfter.
  ///
  /// In en, this message translates to:
  /// **'Now (kg)'**
  String get commStoryAfter;

  /// No description provided for @commConsentQuote.
  ///
  /// In en, this message translates to:
  /// **'I agree FitCognix may publish my first name, result and quote.'**
  String get commConsentQuote;

  /// No description provided for @commConsentPhotos.
  ///
  /// In en, this message translates to:
  /// **'Also show my before / after photos (optional, can be withdrawn).'**
  String get commConsentPhotos;

  /// No description provided for @commStoryPending.
  ///
  /// In en, this message translates to:
  /// **'Waiting for trainer approval'**
  String get commStoryPending;

  /// No description provided for @commStorySent.
  ///
  /// In en, this message translates to:
  /// **'Story sent for approval'**
  String get commStorySent;

  /// No description provided for @commWithdrawPhotos.
  ///
  /// In en, this message translates to:
  /// **'Remove photos'**
  String get commWithdrawPhotos;

  /// No description provided for @commCheer.
  ///
  /// In en, this message translates to:
  /// **'Cheer'**
  String get commCheer;

  /// No description provided for @commApprove.
  ///
  /// In en, this message translates to:
  /// **'Approve'**
  String get commApprove;

  /// No description provided for @commSendBack.
  ///
  /// In en, this message translates to:
  /// **'Send back'**
  String get commSendBack;

  /// No description provided for @msgEmpty.
  ///
  /// In en, this message translates to:
  /// **'No conversations yet.'**
  String get msgEmpty;

  /// No description provided for @msgHint.
  ///
  /// In en, this message translates to:
  /// **'Write a message'**
  String get msgHint;

  /// No description provided for @msgSeen.
  ///
  /// In en, this message translates to:
  /// **'Seen'**
  String get msgSeen;

  /// No description provided for @msgSafety.
  ///
  /// In en, this message translates to:
  /// **'Not for emergencies. For chest pain, fainting or injury call 112 or see a doctor.'**
  String get msgSafety;

  /// No description provided for @msgTrainer.
  ///
  /// In en, this message translates to:
  /// **'Trainer'**
  String get msgTrainer;

  /// No description provided for @msgDietitian.
  ///
  /// In en, this message translates to:
  /// **'Dietitian'**
  String get msgDietitian;

  /// No description provided for @inboxEmpty.
  ///
  /// In en, this message translates to:
  /// **'You’re all caught up.'**
  String get inboxEmpty;

  /// No description provided for @inboxReadAll.
  ///
  /// In en, this message translates to:
  /// **'Mark all read'**
  String get inboxReadAll;

  /// No description provided for @privIntro.
  ///
  /// In en, this message translates to:
  /// **'You decide what FitCognix may use. Each choice is dated and you can change it any time (DPDP Act 2023).'**
  String get privIntro;

  /// No description provided for @privHealth.
  ///
  /// In en, this message translates to:
  /// **'Health data'**
  String get privHealth;

  /// No description provided for @privPhotos.
  ///
  /// In en, this message translates to:
  /// **'Photos'**
  String get privPhotos;

  /// No description provided for @privAi.
  ///
  /// In en, this message translates to:
  /// **'AI processing'**
  String get privAi;

  /// No description provided for @privMarketing.
  ///
  /// In en, this message translates to:
  /// **'Offers & marketing'**
  String get privMarketing;

  /// No description provided for @privSince.
  ///
  /// In en, this message translates to:
  /// **'since {date}'**
  String privSince(String date);

  /// No description provided for @privAiOff.
  ///
  /// In en, this message translates to:
  /// **'AI is off: the coach, plan drafts, weekly review and photo logging are paused until you allow AI processing in the Privacy centre.'**
  String get privAiOff;

  /// No description provided for @privMinorDiet.
  ///
  /// In en, this message translates to:
  /// **'Members under 18 get diet plans from a trainer or dietitian only — no AI diet drafts.'**
  String get privMinorDiet;

  /// No description provided for @privExport.
  ///
  /// In en, this message translates to:
  /// **'Download my data'**
  String get privExport;

  /// No description provided for @privExported.
  ///
  /// In en, this message translates to:
  /// **'Your data is ready ({size} KB). Copied to the clipboard.'**
  String privExported(String size);

  /// No description provided for @privDelete.
  ///
  /// In en, this message translates to:
  /// **'Delete my account'**
  String get privDelete;

  /// No description provided for @privDeleteBody.
  ///
  /// In en, this message translates to:
  /// **'This erases your health, workout, food, photo, message and AI data and signs you out. GST invoices are kept for 8 years as the law requires. Type DELETE to confirm.'**
  String get privDeleteBody;

  /// No description provided for @privGuardian.
  ///
  /// In en, this message translates to:
  /// **'Parent / guardian'**
  String get privGuardian;

  /// No description provided for @privGuardianName.
  ///
  /// In en, this message translates to:
  /// **'Guardian’s name'**
  String get privGuardianName;

  /// No description provided for @privGuardianPhone.
  ///
  /// In en, this message translates to:
  /// **'Guardian’s phone'**
  String get privGuardianPhone;

  /// No description provided for @privGuardianConsent.
  ///
  /// In en, this message translates to:
  /// **'I am the parent or guardian and I consent to this membership.'**
  String get privGuardianConsent;

  /// No description provided for @privGuardianNeeded.
  ///
  /// In en, this message translates to:
  /// **'Under 18: a parent or guardian must give their name, phone and consent.'**
  String get privGuardianNeeded;

  /// No description provided for @progMuscle.
  ///
  /// In en, this message translates to:
  /// **'Muscle mass'**
  String get progMuscle;

  /// No description provided for @progVisceral.
  ///
  /// In en, this message translates to:
  /// **'Visceral fat'**
  String get progVisceral;

  /// No description provided for @progBodyComp.
  ///
  /// In en, this message translates to:
  /// **'Body composition'**
  String get progBodyComp;

  /// No description provided for @progSinceFirst.
  ///
  /// In en, this message translates to:
  /// **'{value} since first scan'**
  String progSinceFirst(String value);

  /// No description provided for @progBandHealthy.
  ///
  /// In en, this message translates to:
  /// **'Healthy range (1–9)'**
  String get progBandHealthy;

  /// No description provided for @progBandUpper.
  ///
  /// In en, this message translates to:
  /// **'Upper range (10–12)'**
  String get progBandUpper;

  /// No description provided for @progBandHigh.
  ///
  /// In en, this message translates to:
  /// **'High (13+) — talk to your trainer'**
  String get progBandHigh;

  /// No description provided for @progNoScan.
  ///
  /// In en, this message translates to:
  /// **'No scan yet — add muscle mass and visceral fat from the studio scanner.'**
  String get progNoScan;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en', 'hi', 'kn'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
    case 'hi':
      return AppLocalizationsHi();
    case 'kn':
      return AppLocalizationsKn();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
